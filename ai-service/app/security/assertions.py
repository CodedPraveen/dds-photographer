"""Reference validation for resource-bound internal assertions.

The caller must supply a cryptographic verifier. This module deliberately does
not choose a production signing algorithm, key store, or replay backend.
"""

from __future__ import annotations

import hashlib
import json
import threading
from dataclasses import dataclass
from enum import StrEnum
from typing import Callable, Mapping


class AssertionErrorCode(ValueError):
    """Safe assertion validation failure without token or request details."""


class RequestDisposition(StrEnum):
    EXECUTE = "execute"
    DUPLICATE = "duplicate"


_BOUND_FIELDS = (
    "gallery_id",
    "visitor_id",
    "consent_id",
    "verified_identity_ref",
    "operation",
    "media_id",
    "subject_authorization_id",
    "authorization_generation",
    "idempotency_key",
)
_REQUEST_FIELDS = frozenset((*_BOUND_FIELDS, "request_id"))
_CLAIM_FIELDS = frozenset(("iss", "aud", "iat", "exp", "jti", *_BOUND_FIELDS))


@dataclass(frozen=True)
class VerifiedRequest:
    claims: Mapping[str, object]
    request_id: str
    idempotency_key: str
    request_digest: str
    disposition: RequestDisposition


class ReplayLedger:
    """Thread-safe in-memory reference ledger; not suitable for production."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._request_ids: set[str] = set()
        self._operations: dict[str, str] = {}

    def claim(self, request_id: str, idempotency_key: str, digest: str) -> RequestDisposition:
        with self._lock:
            if request_id in self._request_ids:
                raise AssertionErrorCode("replayed_request")
            prior_digest = self._operations.get(idempotency_key)
            self._request_ids.add(request_id)
            if prior_digest is not None:
                if prior_digest != digest:
                    raise AssertionErrorCode("idempotency_conflict")
                return RequestDisposition.DUPLICATE
            self._operations[idempotency_key] = digest
            return RequestDisposition.EXECUTE


def _required_text(claims: Mapping[str, object], key: str) -> str:
    value = claims.get(key)
    if not isinstance(value, str) or not value:
        raise AssertionErrorCode("invalid_assertion")
    return value


def _canonical_digest(request: Mapping[str, object]) -> str:
    payload = {key: request.get(key) for key in _BOUND_FIELDS}
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def validate_bound_request(
    token: str,
    request: Mapping[str, object],
    *,
    verify_signature: Callable[[str], Mapping[str, object]],
    ledger: ReplayLedger,
    expected_issuer: str,
    expected_audience: str,
    now: int,
) -> VerifiedRequest:
    """Authenticate via injected verifier, bind every resource, then claim replay state."""
    if not isinstance(token, str) or not token or not isinstance(request, Mapping):
        raise AssertionErrorCode("invalid_assertion")
    if set(request) != _REQUEST_FIELDS:
        raise AssertionErrorCode("invalid_request")
    try:
        claims = verify_signature(token)
    except Exception:
        raise AssertionErrorCode("invalid_assertion") from None
    if not isinstance(claims, Mapping):
        raise AssertionErrorCode("invalid_assertion")
    if set(claims) != _CLAIM_FIELDS:
        raise AssertionErrorCode("invalid_assertion")

    if claims.get("iss") != expected_issuer or claims.get("aud") != expected_audience:
        raise AssertionErrorCode("invalid_assertion")
    issued_at = claims.get("iat")
    expires_at = claims.get("exp")
    if (
        isinstance(issued_at, bool)
        or not isinstance(issued_at, int)
        or isinstance(expires_at, bool)
        or not isinstance(expires_at, int)
        or issued_at > now
        or expires_at <= now
        or expires_at <= issued_at
    ):
        raise AssertionErrorCode("expired_or_invalid_assertion")

    request_id = _required_text(claims, "jti")
    if request.get("request_id") != request_id:
        raise AssertionErrorCode("resource_binding_mismatch")
    for field in _BOUND_FIELDS:
        if field == "authorization_generation":
            claim_value = claims.get(field)
            request_value = request.get(field)
            if (
                isinstance(claim_value, bool)
                or not isinstance(claim_value, int)
                or claim_value < 1
                or request_value != claim_value
            ):
                raise AssertionErrorCode("resource_binding_mismatch")
            continue
        claim_value = _required_text(claims, field)
        request_value = request.get(field)
        if not isinstance(request_value, str) or request_value != claim_value:
            raise AssertionErrorCode("resource_binding_mismatch")

    digest = _canonical_digest(request)
    disposition = ledger.claim(request_id, str(claims["idempotency_key"]), digest)
    return VerifiedRequest(
        claims=claims,
        request_id=request_id,
        idempotency_key=str(claims["idempotency_key"]),
        request_digest=digest,
        disposition=disposition,
    )
