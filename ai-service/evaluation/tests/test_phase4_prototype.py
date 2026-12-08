import pytest
from fastapi.testclient import TestClient

from evaluation.engine import ProcessingCode, ScanResult, ScannedFace
from evaluation.phase4_prototype import (
    NOTICE_VERSION, SESSION_COOKIE, Phase4Prototype, PrototypeError, create_app,
)
from evaluation.tests.test_engine import png
import numpy as np


GALLERY = "synthetic-gallery-a"
OTHER = "synthetic-gallery-b"
VISITOR = "synthetic-visitor-a"
MODEL = ("sface", "2021dec")


class Engine:
    recognition_model = MODEL

    def __init__(self):
        self.faces = 1
        self.code = ProcessingCode.OK
        self.calls = 0

    def scan(self, item):
        self.calls += 1
        if self.code != ProcessingCode.OK:
            return ScanResult(self.code)
        return ScanResult(ProcessingCode.OK, self.faces, faces=tuple(
            ScannedFace(i, ProcessingCode.OK, (1, 1, 10, 10), 0, np.ones(128, np.float32))
            for i in range(self.faces)))


class Search:
    def __init__(self, engine):
        self.engine = engine
        self.calls = 0

    def search(self, gallery, image, config, *, face_index=None):
        self.calls += 1
        assert gallery == GALLERY and image.authorized_non_production is True
        return {"total_photographs": 1, "model": {"id": MODEL[0], "version": MODEL[1]},
                "search_latency_ms": 2, "results": [{"media_id": "synthetic-photo", "matching_face_count": 2}]}


@pytest.fixture
def fixture(monkeypatch):
    monkeypatch.setattr("evaluation.phase4_prototype.check_environment", lambda: None)
    engine = Engine()
    now = [100.0]
    prototype = Phase4Prototype(engine, threshold=.363, clock=lambda: now[0])
    search = Search(engine)
    prototype.search = search
    token = prototype.issue_session(GALLERY, VISITOR, synthetic=True, adult_fixture=True)
    with TestClient(create_app(prototype), base_url="http://127.0.0.1",
                    client=("127.0.0.1", 30000), cookies={SESSION_COOKIE: token}) as client:
        yield prototype, client, engine, search, now, token


def consent(client):
    return client.post(f"/prototype/{GALLERY}/consent", json={"accepted": True, "notice_version": NOTICE_VERSION})


def selfie(client, data=None):
    data = png(np.zeros((12, 12, 3), np.uint8)) if data is None else data
    return client.post(f"/prototype/{GALLERY}/selfie", content=data,
                       headers={"Content-Type": "image/png"})


def test_notice_is_provisional_and_opt_in_is_separate(fixture):
    prototype, client, engine, _, _, token = fixture
    page = client.get(f"/prototype/{GALLERY}")
    assert page.status_code == 200 and "NOT APPROVED" in page.text
    assert 'type="checkbox"' in page.text and "checked" not in page.text.split('type="checkbox"')[1].split(">")[0]
    assert "Find my photos" in page.text and "max-width:600px" in page.text
    assert selfie(client).json() == {"code": "consent_required"}
    assert engine.calls == 0
    assert client.post(f"/prototype/{GALLERY}/consent", json={"accepted": False,
                                                                "notice_version": NOTICE_VERSION}).status_code == 403
    assert client.post(f"/prototype/{GALLERY}/consent", json={"accepted": True,
                                                                "notice_version": "wrong"}).status_code == 403
    assert consent(client).json()["status"] == "consented"
    assert prototype.sessions[token].events[-1]["action"] == "consent_granted"
    assert prototype.sessions[token].events[-1]["notice_version"] == NOTICE_VERSION


def test_upload_selection_search_clear_and_withdraw(fixture):
    prototype, client, engine, search, _, token = fixture
    consent(client)
    engine.faces = 2
    assert selfie(client).json()["status"] == "face_selection_required"
    assert client.post(f"/prototype/{GALLERY}/search", json={}).json()["code"] == "multiple_query_faces_require_selection"
    assert search.calls == 0
    result = client.post(f"/prototype/{GALLERY}/search", json={"face_index": 1}).json()
    assert result["status"] == "matches" and result["results"] == [
        {"media_id": "synthetic-photo", "matching_face_count": 2}]
    assert "embedding" not in str(result) and "query_sha256" not in result
    assert client.post(f"/prototype/{GALLERY}/clear").json()["status"] == "cleared"
    assert prototype.sessions[token].pending is None and prototype.sessions[token].allowed_media == set()
    assert client.post(f"/prototype/{GALLERY}/withdraw").json()["status"] == "withdrawn"
    assert prototype.sessions[token].consent is False
    assert selfie(client).json()["code"] == "consent_required"


def test_invalid_oversized_no_face_and_rate_limits(fixture):
    prototype, client, engine, _, _, token = fixture
    consent(client)
    assert selfie(client, b"invalid").json()["code"] == "invalid_selfie"
    engine.code = ProcessingCode.NO_FACE
    assert selfie(client).json()["code"] == "no_face"
    assert selfie(client).json()["code"] == "no_face"
    assert selfie(client).json()["code"] == "upload_limit"
    assert prototype.sessions[token].pending is None
    assert client.post(f"/prototype/{GALLERY}/selfie", content=b"x" * (25 * 1024 * 1024 + 1),
                       headers={"Content-Type": "image/png"}).json()["code"] == "invalid_or_oversized_selfie"


def test_cross_gallery_session_and_expiry(fixture):
    prototype, client, engine, _, now, token = fixture
    assert client.get(f"/prototype/{OTHER}").json()["code"] == "unauthorized_gallery"
    assert client.post(f"/prototype/{OTHER}/consent", json={"accepted": True,
                                                             "notice_version": NOTICE_VERSION}).status_code == 403
    consent(client)
    selfie(client)
    now[0] += 301
    assert client.post(f"/prototype/{GALLERY}/search", json={}).json()["code"] == "synthetic_selfie_required"
    assert prototype.sessions[token].pending is None
    now[0] += 600
    assert client.get(f"/prototype/{GALLERY}").json()["code"] == "session_expired"
    assert prototype.sessions[token].consent is False


def test_operator_session_requires_synthetic_adult_assertions(fixture):
    prototype, client, _, _, _, _ = fixture
    with pytest.raises(PrototypeError):
        prototype.issue_session(GALLERY, VISITOR, synthetic=False, adult_fixture=True)
    with pytest.raises(PrototypeError):
        prototype.issue_session(GALLERY, VISITOR, synthetic=True, adult_fixture=False)
    response = client.post(f"/prototype/{GALLERY}/consent", content=b"bad",
                           headers={"Content-Type": "application/json"})
    assert response.json()["code"] == "invalid_request"


def test_no_match_search_limit_and_transient_cleanup(fixture):
    prototype, client, _, search, now, token = fixture
    consent(client)
    assert selfie(client).json()["status"] == "ready_to_search"
    search.search = lambda *args, **kwargs: {
        "total_photographs": 0, "model": {"id": MODEL[0], "version": MODEL[1]},
        "search_latency_ms": 1, "results": []}
    for _ in range(5):
        assert client.post(f"/prototype/{GALLERY}/search", json={}).json()["status"] == "no_match"
    assert client.post(f"/prototype/{GALLERY}/search", json={}).json()["code"] == "search_limit"
    assert prototype.sessions[token].pending is not None
    now[0] += 301
    prototype.purge_expired()
    assert prototype.sessions[token].pending is None
    assert prototype.sessions[token].allowed_media == set()


def test_internal_only_peer_and_missing_session(fixture):
    prototype, client, _, _, _, _ = fixture
    with TestClient(create_app(prototype), base_url="http://127.0.0.1",
                    client=("127.0.0.1", 30001)) as unknown:
        assert unknown.get(f"/prototype/{GALLERY}").json()["code"] == "unauthorized_gallery"
    with TestClient(create_app(prototype), base_url="http://example.test",
                    client=("192.0.2.1", 30001)) as remote:
        assert remote.get(f"/prototype/{GALLERY}").json()["code"] == "internal_evaluation_only"
