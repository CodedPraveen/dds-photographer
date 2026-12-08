import base64
import time

import pytest
from fastapi.testclient import TestClient

from evaluation.phase5_qr import QRPrototype, create_app, QR_LIFETIME
from evaluation.phase4_prototype import PrototypeError


GALLERY = "synthetic-gallery-a"
OTHER = "synthetic-gallery-b"


class Faces:
    def validate_scope(self, *values):
        if any(not value.startswith("synthetic-") for value in values):
            raise ValueError("synthetic scope")


class Visitor:
    faces = Faces()
    sessions = {"visitor-token": type("Session", (), {"visitor": "synthetic-visitor"})()}

    def run_search(self, token, gallery, face_index, *, offset, limit):
        assert token == "visitor-token" and gallery == GALLERY
        return {"status": "matches", "results": [{"media_id": "synthetic-photo", "matching_face_count": 1}],
                "total_photographs": 1, "model": {"id": "sface", "version": "2021dec"}, "search_latency_ms": 1}

    def _session(self, token, gallery):
        if token != "visitor-token" or gallery != GALLERY:
            raise PrototypeError("unauthorized_gallery")
        return self.sessions[token]


@pytest.fixture
def qr(monkeypatch):
    monkeypatch.setattr("evaluation.phase5_qr.check_environment", lambda: None)
    return QRPrototype(Visitor(), secret=b"test-secret", clock=lambda: 1000)


def test_real_qr_generation_decode_status_regeneration_and_revoke(qr):
    first = qr.generate(GALLERY, admin_authorized=True)
    assert first["qr_png"].startswith(b"\x89PNG")
    assert len(first["qr_png"]) > 100
    assert qr.resolve(first["token"])["gallery_id"] == GALLERY
    second = qr.generate(GALLERY, admin_authorized=True)
    with pytest.raises(PrototypeError, match="revoked"):
        qr.resolve(first["token"])
    assert qr.resolve(second["token"])["status"] == "active"
    assert qr.revoke(second["token"], admin_authorized=True)["status"] == "revoked"
    with pytest.raises(PrototypeError, match="revoked"):
        qr.resolve(second["token"])
    with pytest.raises(PrototypeError, match="admin"):
        qr.generate(GALLERY, admin_authorized=False)


def test_qr_tamper_expiry_and_scope(qr):
    record = qr.generate(GALLERY, admin_authorized=True)
    with pytest.raises(PrototypeError, match="invalid"):
        qr.resolve(record["token"] + "x")
    qr.clock = lambda: 1000 + QR_LIFETIME
    with pytest.raises(PrototypeError, match="expired"):
        qr.resolve(record["token"])
    with pytest.raises(ValueError):
        qr.generate("real-gallery", admin_authorized=True)


def test_personalized_collection_is_session_and_gallery_scoped(qr):
    qr.clock = lambda: 1000
    collection = qr.personalized("visitor-token", GALLERY)
    assert collection["collection_id"]
    item = qr.collection(collection["collection_id"], "visitor-token", GALLERY)
    assert item["media_ids"] == ("synthetic-photo",)
    with pytest.raises(PrototypeError):
        qr.collection(collection["collection_id"], "visitor-token", OTHER)
    assert qr.clear(collection["collection_id"], "visitor-token", GALLERY) == {"status": "cleared"}
    with pytest.raises(PrototypeError):
        qr.collection(collection["collection_id"], "visitor-token", GALLERY)


def test_personalized_expiration_and_withdrawal_cleanup(qr):
    now = [1000]
    qr.clock = lambda: now[0]
    collection = qr.personalized("visitor-token", GALLERY)
    now[0] += 901
    qr.purge()
    with pytest.raises(PrototypeError, match="expired"):
        qr.collection(collection["collection_id"], "visitor-token", GALLERY)


def test_internal_app_admin_and_landing_boundaries(qr):
    with TestClient(create_app(qr, admin_authorized=False), base_url="http://127.0.0.1",
                    client=("127.0.0.1", 30000)) as client:
        assert client.get(f"/admin/qr/{GALLERY}").json()["code"] == "admin_authorization_required"
    with TestClient(create_app(qr, admin_authorized=True), base_url="http://127.0.0.1",
                    client=("127.0.0.1", 30000)) as client:
        generated = client.get(f"/admin/qr/{GALLERY}")
        assert generated.status_code == 200
        body = generated.json()
        assert base64.b64decode(body["qr_png_base64"]).startswith(b"\x89PNG")
        assert client.get(f"/qr/{body['token']}/landing").status_code == 200
        assert "does not bypass" in client.get(f"/qr/{body['token']}/landing").text
