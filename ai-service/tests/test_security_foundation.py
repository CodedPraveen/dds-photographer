"""Synthetic security regression tests for the Phase 4 reference foundation."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import sqlite3
import threading

import pytest

from app.security.assertions import (
    AssertionErrorCode,
    ReplayLedger,
    RequestDisposition,
    validate_bound_request,
)
from app.security.multi_face import (
    FaceAuthorization,
    FaceOutcomeCode,
    process_authorized_detections,
)
from app.security.reference_store import IndexLease, ReferenceStore


_TEST_KEY = b"unit-test-only-key-not-for-production"
_ISSUER = "test-next"
_AUDIENCE = "test-ai"


def _b64(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _signed_token(claims: dict) -> str:
    header = _b64(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    payload = _b64(json.dumps(claims, sort_keys=True, separators=(",", ":")).encode())
    signing_input = f"{header}.{payload}".encode("ascii")
    signature = _b64(hmac.new(_TEST_KEY, signing_input, hashlib.sha256).digest())
    return f"{header}.{payload}.{signature}"


def _verify_test_token(token: str) -> dict:
    header, payload, signature = token.split(".")
    signing_input = f"{header}.{payload}".encode("ascii")
    expected = _b64(hmac.new(_TEST_KEY, signing_input, hashlib.sha256).digest())
    if not hmac.compare_digest(expected, signature):
        raise ValueError("invalid signature")
    header_value = json.loads(base64.urlsafe_b64decode(header + "=" * (-len(header) % 4)))
    claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    if header_value.get("alg") != "HS256":
        raise ValueError("unsupported test algorithm")
    return claims


def _request(request_id: str = "jti-1") -> dict[str, str]:
    return {
        "gallery_id": "gallery-a",
        "visitor_id": "visitor-a",
        "consent_id": "consent-a",
        "verified_identity_ref": "identity-a",
        "operation": "photo.index",
        "media_id": "media-a",
        "subject_authorization_id": "subject-a",
        "authorization_generation": 1,
        "request_id": request_id,
        "idempotency_key": "index-op-a",
    }


def _claims(request: dict[str, str], *, request_id: str = "jti-1", exp: int = 200) -> dict:
    return {
        "iss": _ISSUER,
        "aud": _AUDIENCE,
        "iat": 100,
        "exp": exp,
        "jti": request_id,
        **{key: request[key] for key in request if key != "request_id"},
    }


def _authenticate(request, claims=None, *, now=150, ledger=None):
    claims = claims or _claims(request)
    return validate_bound_request(
        _signed_token(claims),
        request,
        verify_signature=_verify_test_token,
        ledger=ledger or ReplayLedger(),
        expected_issuer=_ISSUER,
        expected_audience=_AUDIENCE,
        now=now,
    )


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("gallery_id", "gallery-b"),
        ("media_id", "media-b"),
        ("subject_authorization_id", "subject-b"),
        ("authorization_generation", 2),
        ("operation", "photo.delete"),
        ("visitor_id", "visitor-b"),
        ("consent_id", "consent-b"),
        ("verified_identity_ref", "identity-b"),
        ("request_id", "jti-other"),
    ],
)
def test_bound_assertion_rejects_request_resource_substitution(field, value):
    request = _request()
    claims = _claims(request)
    request[field] = value
    with pytest.raises(AssertionErrorCode, match="resource_binding_mismatch"):
        _authenticate(request, claims)


def test_expired_assertion_is_rejected_before_replay_claim():
    request = _request()
    with pytest.raises(AssertionErrorCode, match="expired_or_invalid_assertion"):
        _authenticate(request, _claims(request, exp=120), now=150)


def test_modified_token_signature_is_rejected():
    request = _request()
    token = _signed_token(_claims(request))
    tampered = token[:-2] + ("aa" if token[-2:] != "aa" else "bb")
    with pytest.raises(AssertionErrorCode, match="invalid_assertion"):
        validate_bound_request(
            tampered,
            request,
            verify_signature=_verify_test_token,
            ledger=ReplayLedger(),
            expected_issuer=_ISSUER,
            expected_audience=_AUDIENCE,
            now=150,
        )


@pytest.mark.parametrize(
    ("field", "value"),
    [("iss", "untrusted-next"), ("aud", "public-browser")],
)
def test_wrong_issuer_or_audience_is_rejected(field, value):
    request = _request()
    claims = _claims(request)
    claims[field] = value
    with pytest.raises(AssertionErrorCode, match="invalid_assertion"):
        _authenticate(request, claims)


@pytest.mark.parametrize(
    "change",
    [
        lambda claims: claims.pop("consent_id"),
        lambda claims: claims.update(extra="unbound"),
        lambda claims: claims.update(jti=""),
        lambda claims: claims.update(authorization_generation=True),
        lambda claims: claims.update(iat=True),
        lambda claims: claims.update(exp=150),
        lambda claims: claims.update(iat=151),
        lambda claims: claims.update(exp=99),
    ],
)
def test_malformed_or_invalid_claims_fail_closed(change):
    request = _request()
    claims = _claims(request)
    change(claims)
    with pytest.raises(AssertionErrorCode):
        _authenticate(request, claims)


def test_unbound_request_fields_are_rejected():
    request = _request()
    request["unbound_threshold"] = 0.01
    with pytest.raises(AssertionErrorCode, match="invalid_request"):
        _authenticate(request)


def test_replayed_request_id_is_rejected():
    request = _request()
    token = _signed_token(_claims(request))
    ledger = ReplayLedger()
    validate_bound_request(
        token, request, verify_signature=_verify_test_token, ledger=ledger,
        expected_issuer=_ISSUER, expected_audience=_AUDIENCE, now=150,
    )
    with pytest.raises(AssertionErrorCode, match="replayed_request"):
        validate_bound_request(
            token, request, verify_signature=_verify_test_token, ledger=ledger,
            expected_issuer=_ISSUER, expected_audience=_AUDIENCE, now=150,
        )


def test_valid_retry_requires_fresh_request_id_and_same_idempotent_payload():
    first = _request("jti-1")
    ledger = ReplayLedger()
    assert _authenticate(first, ledger=ledger).disposition is RequestDisposition.EXECUTE
    retry = _request("jti-2")
    result = _authenticate(retry, _claims(retry, request_id="jti-2"), ledger=ledger)
    assert result.disposition is RequestDisposition.DUPLICATE
    changed = _request("jti-3")
    changed["media_id"] = "different-media"
    with pytest.raises(AssertionErrorCode, match="resource_binding_mismatch"):
        _authenticate(changed, _claims(retry, request_id="jti-3"), ledger=ledger)


def _seed_store(store: ReferenceStore) -> None:
    for gallery in ("gallery-a", "gallery-b"):
        store.add_gallery(gallery)
        store.add_visitor(gallery, f"visitor-{gallery[-1]}")
        store.add_identity(gallery, f"visitor-{gallery[-1]}", f"identity-{gallery[-1]}")
        store.grant_consent(
            gallery,
            f"visitor-{gallery[-1]}",
            f"consent-{gallery[-1]}",
            f"identity-{gallery[-1]}",
        )
        store.add_media(gallery, f"media-{gallery[-1]}")
        store.authorize_subject(gallery, f"subject-{gallery[-1]}")
        store.authorize_media(gallery, f"media-{gallery[-1]}", f"subject-{gallery[-1]}")


@pytest.fixture
def reference_store():
    store = ReferenceStore()
    _seed_store(store)
    try:
        yield store
    finally:
        store.close()


@pytest.mark.parametrize(
    "statement,params",
    [
        (
            "INSERT INTO eligibility VALUES (?, ?, ?, 1, 1)",
            ("gallery-b", "media-a", "subject-a"),
        ),
        (
            "INSERT INTO embeddings VALUES (?, ?, ?, ?, ?)",
            ("gallery-b", "embedding-x", "media-a", "subject-a", 1),
        ),
        (
            "INSERT INTO processing_jobs VALUES (?, ?, ?, ?, ?, ?, 'running')",
            ("gallery-b", "job-x", "media-a", "subject-a", 1, "idem-x"),
        ),
        (
            "INSERT INTO search_requests VALUES (?, ?, ?, ?, ?, 'search')",
            ("gallery-b", "request-x", "visitor-a", "consent-a", "identity-a"),
        ),
        (
            "INSERT INTO deletion_requests VALUES (?, ?, 'subject', NULL, NULL, ?, ?, 'pending')",
            ("gallery-b", "delete-x", "subject-a", "delete-idem-x"),
        ),
    ],
)
def test_reference_constraints_reject_cross_gallery_relationships(
    reference_store, statement, params
):
    with pytest.raises(sqlite3.IntegrityError):
        with reference_store._transaction():
            reference_store._run(statement, params)


def test_search_request_requires_consent_bound_to_same_gallery(reference_store):
    with pytest.raises(sqlite3.IntegrityError):
        with reference_store._transaction():
            reference_store._run(
                "INSERT INTO search_requests VALUES (?, ?, ?, ?, ?, 'search')",
                ("gallery-a", "request-x", "visitor-b", "consent-b", "identity-b"),
            )


def test_search_request_requires_the_exact_active_consent(reference_store):
    reference_store.grant_consent("gallery-a", "visitor-a", "consent-a2", "identity-a")
    with reference_store._transaction():
        reference_store._run(
            "UPDATE consents SET active = 0 WHERE gallery_id = ? AND consent_id = ?",
            ("gallery-a", "consent-a"),
        )
    with pytest.raises(ValueError, match="consent_not_active"):
        reference_store.create_search_request(
            "gallery-a", "request-stale-consent", "visitor-a", "consent-a", "identity-a"
        )
    reference_store.create_search_request(
        "gallery-a", "request-current-consent", "visitor-a", "consent-a2", "identity-a"
    )


def test_deletion_idempotency_key_cannot_cross_gallery(reference_store):
    reference_store.request_deletion(
        "gallery-a", "delete-a", "media", "media-a", "shared-delete-key"
    )
    with pytest.raises(ValueError, match="idempotency_conflict"):
        reference_store.request_deletion(
            "gallery-b", "delete-b", "media", "media-b", "shared-delete-key"
        )


def test_idempotent_withdrawal_fences_stale_worker_and_preserves_other_subject(
    reference_store,
):
    lease_a = reference_store.start_index(
        "gallery-a", "job-a", "media-a", "subject-a", "index-a"
    )
    lease_b = reference_store.start_index(
        "gallery-a", "job-b", "media-a", "subject-a", "index-b"
    )
    # A second individually authorized subject in the same gallery is unaffected.
    reference_store.authorize_subject("gallery-a", "subject-a2")
    reference_store.authorize_media("gallery-a", "media-a", "subject-a2")
    lease_a2 = reference_store.start_index(
        "gallery-a", "job-a2", "media-a", "subject-a2", "index-a2"
    )
    assert reference_store.commit_index(lease_b, "embed-a")
    assert reference_store.commit_index(lease_a2, "embed-a2")

    generation_before = reference_store.generation("gallery-a", "subject-a")
    deletion = reference_store.request_deletion(
        "gallery-a", "delete-a", "subject", "subject-a", "delete-idem-a"
    )
    assert reference_store.generation("gallery-a", "subject-a") == generation_before + 1
    assert reference_store.request_deletion(
        "gallery-a", "delete-retry", "subject", "subject-a", "delete-idem-a"
    ) == deletion
    assert not reference_store.search_allowed("gallery-a", "visitor-a", "subject-a")
    assert "subject-a" not in reference_store.searchable_authorizations("gallery-a")
    assert reference_store.commit_index(lease_a, "stale-embed") is False
    assert reference_store.index_status("gallery-a", "job-a") == "cancelled"
    assert reference_store.embedding_ids("gallery-a", "subject-a") == ("embed-a",)

    assert reference_store.complete_deletion("gallery-a", deletion)
    assert reference_store.complete_deletion("gallery-a", deletion)  # retry is a no-op
    assert reference_store.embedding_ids("gallery-a", "subject-a") == ()
    assert reference_store.embedding_ids("gallery-a", "subject-a2") == ("embed-a2",)
    assert not reference_store.search_allowed("gallery-a", "visitor-a", "subject-a")
    assert reference_store.search_allowed("gallery-a", "visitor-a", "subject-a2")


def test_concurrent_withdrawal_wins_against_late_worker_commit(reference_store):
    lease = reference_store.start_index(
        "gallery-a", "race-job", "media-a", "subject-a", "race-index"
    )
    continue_worker = threading.Event()
    finished = threading.Event()
    result = {}

    def stale_worker():
        continue_worker.wait(timeout=5)
        result["committed"] = reference_store.commit_index(lease, "late-embedding")
        finished.set()

    worker = threading.Thread(target=stale_worker)
    worker.start()
    reference_store.request_deletion(
        "gallery-a", "race-delete", "subject", "subject-a", "race-delete-idem"
    )
    continue_worker.set()
    assert finished.wait(timeout=5)
    worker.join(timeout=5)
    assert result["committed"] is False
    assert reference_store.embedding_ids("gallery-a", "subject-a") == ()


def test_index_lease_cannot_substitute_media_or_subject(reference_store):
    reference_store.add_media("gallery-a", "media-a2")
    reference_store.authorize_subject("gallery-a", "subject-a2")
    reference_store.authorize_media("gallery-a", "media-a2", "subject-a")
    reference_store.authorize_media("gallery-a", "media-a", "subject-a2")
    lease = reference_store.start_index(
        "gallery-a", "bound-job", "media-a", "subject-a", "bound-index"
    )

    forged_media = IndexLease(
        lease.gallery_id, lease.job_id, "media-a2", lease.subject_authorization_id, lease.generation
    )
    assert not reference_store.commit_index(forged_media, "wrong-media-embedding")
    assert reference_store.embedding_ids("gallery-a") == ()

    valid_lease = reference_store.start_index(
        "gallery-a", "bound-job-2", "media-a", "subject-a", "bound-index-2"
    )
    forged_subject = IndexLease(
        valid_lease.gallery_id, valid_lease.job_id, valid_lease.media_id, "subject-a2", valid_lease.generation
    )
    assert not reference_store.commit_index(forged_subject, "wrong-subject-embedding")
    assert reference_store.embedding_ids("gallery-a") == ()


def test_pending_deletion_blocks_search_and_retry_does_not_reauthorize(reference_store):
    lease = reference_store.start_index(
        "gallery-a", "pending-job", "media-a", "subject-a", "pending-index"
    )
    assert reference_store.commit_index(lease, "before-withdrawal")
    deletion = reference_store.request_deletion(
        "gallery-a", "pending-delete", "subject", "subject-a", "pending-idem"
    )
    assert not reference_store.search_allowed("gallery-a", "visitor-a", "subject-a")
    assert reference_store.embedding_ids("gallery-a", "subject-a") == ("before-withdrawal",)
    assert reference_store.complete_deletion("gallery-a", deletion)
    assert not reference_store.search_allowed("gallery-a", "visitor-a", "subject-a")
    with pytest.raises(ValueError, match="subject_not_active"):
        reference_store.authorize_media("gallery-a", "media-a", "subject-a")


def test_pending_media_deletion_excludes_only_affected_media_from_search(reference_store):
    reference_store.add_media("gallery-a", "media-a2")
    reference_store.authorize_media("gallery-a", "media-a2", "subject-a")
    other_media_lease = reference_store.start_index(
        "gallery-a", "other-media-job", "media-a2", "subject-a", "other-media-index"
    )
    assert reference_store.commit_index(other_media_lease, "other-media-embedding")
    target_media_lease = reference_store.start_index(
        "gallery-a", "target-media-job", "media-a", "subject-a", "target-media-index"
    )
    assert reference_store.commit_index(target_media_lease, "target-media-embedding")
    delete_id = reference_store.request_deletion(
        "gallery-a", "media-delete", "media", "media-a", "media-delete-idem"
    )

    assert reference_store.searchable_embedding_ids(
        "gallery-a", "visitor-a", "consent-a", "identity-a"
    ) == ("other-media-embedding",)
    assert reference_store.embedding_ids("gallery-a", "subject-a") == (
        "other-media-embedding",
        "target-media-embedding",
    )
    assert reference_store.complete_deletion("gallery-a", delete_id)
    assert reference_store.searchable_embedding_ids(
        "gallery-a", "visitor-a", "consent-a", "identity-a"
    ) == ("other-media-embedding",)


def test_searcher_withdrawal_does_not_delete_subject_embeddings(reference_store):
    lease = reference_store.start_index(
        "gallery-a", "searcher-job", "media-a", "subject-a", "searcher-index"
    )
    assert reference_store.commit_index(lease, "subject-embedding")
    deletion = reference_store.request_deletion(
        "gallery-a", "visitor-delete", "visitor", "visitor-a", "visitor-delete-idem"
    )
    assert not reference_store.search_allowed("gallery-a", "visitor-a")
    assert reference_store.embedding_ids("gallery-a", "subject-a") == ("subject-embedding",)
    assert reference_store.complete_deletion("gallery-a", deletion)
    assert reference_store.embedding_ids("gallery-a", "subject-a") == ("subject-embedding",)


def test_restart_recovers_revoked_generation_and_pending_block(tmp_path):
    database = tmp_path / "reference-security.sqlite"
    store = ReferenceStore(database)
    _seed_store(store)
    lease = store.start_index("gallery-a", "recovery-job", "media-a", "subject-a", "recovery-index")
    store.request_deletion(
        "gallery-a", "recovery-delete", "subject", "subject-a", "recovery-delete-idem"
    )
    revoked_generation = store.generation("gallery-a", "subject-a")
    store.close()

    recovered = ReferenceStore(database)
    try:
        assert recovered.generation("gallery-a", "subject-a") == revoked_generation
        assert not recovered.search_allowed("gallery-a", "visitor-a", "subject-a")
        assert recovered.commit_index(lease, "recovery-stale") is False
        assert recovered.embedding_ids("gallery-a", "subject-a") == ()
        assert not recovered.search_allowed("gallery-a", "visitor-a", "subject-a")
    finally:
        recovered.close()


def test_gallery_deletion_blocks_gallery_but_not_other_gallery(reference_store):
    lease_a = reference_store.start_index(
        "gallery-a", "gallery-job-a", "media-a", "subject-a", "gallery-index-a"
    )
    lease_b = reference_store.start_index(
        "gallery-b", "gallery-job-b", "media-b", "subject-b", "gallery-index-b"
    )
    assert reference_store.commit_index(lease_a, "gallery-a-embedding")
    assert reference_store.commit_index(lease_b, "gallery-b-embedding")
    deletion = reference_store.request_deletion(
        "gallery-a", "gallery-delete-a", "gallery", None, "gallery-delete-idem"
    )
    assert not reference_store.search_allowed("gallery-a", "visitor-a")
    assert reference_store.search_allowed("gallery-b", "visitor-b", "subject-b")
    assert not reference_store.commit_index(lease_a, "late-gallery-a")
    assert reference_store.complete_deletion("gallery-a", deletion)
    assert reference_store.embedding_ids("gallery-a") == ()
    assert reference_store.embedding_ids("gallery-b") == ("gallery-b-embedding",)


def test_multiple_faces_use_independent_decisions_and_isolate_failures():
    called = []

    def process_one(detection_id):
        called.append(detection_id)
        if detection_id == "face-authorized-b":
            raise RuntimeError("private inference failure")
        return b"synthetic-only-result"

    outcomes = process_authorized_detections(
        ["face-authorized-a", "face-unknown", "face-denied", "face-minor", "face-authorized-b"],
        {
            "face-authorized-a": FaceAuthorization.AUTHORIZED,
            "face-denied": FaceAuthorization.UNAUTHORIZED,
            "face-minor": FaceAuthorization.MINOR,
            "face-authorized-b": FaceAuthorization.AUTHORIZED,
        },
        process_one,
    )
    assert [item.code for item in outcomes] == [
        FaceOutcomeCode.PROCESSED,
        FaceOutcomeCode.UNKNOWN,
        FaceOutcomeCode.UNAUTHORIZED,
        FaceOutcomeCode.MINOR,
        FaceOutcomeCode.FAILED,
    ]
    assert called == ["face-authorized-a", "face-authorized-b"]


def test_duplicate_detection_ids_are_rejected():
    with pytest.raises(ValueError, match="invalid_detections"):
        process_authorized_detections(["face-a", "face-a"], {}, lambda _face: None)
