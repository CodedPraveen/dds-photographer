import base64
import logging
import os
from contextlib import contextmanager
from pathlib import Path
from threading import Lock
from types import SimpleNamespace
from uuid import uuid4

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from development.api import _configure_development_logging, create_app
from development.store import DevelopmentStore
from evaluation.yunet import YuNetError


def test_development_logger_exposes_info_diagnostics():
    _configure_development_logging()
    logger = logging.getLogger("development.search")

    assert logger.getEffectiveLevel() == logging.INFO
    development_logger = logging.getLogger("development")
    assert any(handler.level == logging.INFO for handler in development_logger.handlers)
    assert development_logger.propagate is True


@pytest.mark.parametrize(
    ("valid_png", "status", "detail"),
    [(False, 422, "invalid_selfie"), (True, 503, "face_detector_unavailable")],
)
def test_search_distinguishes_invalid_images_from_detector_failure(monkeypatch, valid_png, status, detail):
    inference_lock = Lock()

    def fail_detection(_image):
        assert inference_lock.locked()
        raise YuNetError("native detector failed")

    @contextmanager
    def active_consent_transaction():
        yield SimpleNamespace(execute=lambda *_: SimpleNamespace(fetchone=lambda: (1,)))

    monkeypatch.setenv("DEV_FACE_SERVICE_SECRET", "local-test-secret")
    monkeypatch.setattr("development.search.transaction", active_consent_transaction)
    worker = SimpleNamespace(
        detector=SimpleNamespace(detect_faces=fail_detection),
        inference_lock=inference_lock,
    )
    if valid_png:
        encoded, png = cv2.imencode(".png", np.zeros((32, 32, 3), dtype=np.uint8))
        assert encoded
        image = png.tobytes()
    else:
        image = b"invalid PNG"

    with TestClient(create_app(worker)) as client:
        response = client.post(
            "/development/galleries/dev-gallery-test/search",
            headers={"x-dev-face-secret": "local-test-secret"},
            json={
                "participant_id": "dev-participant-test",
                "consent_id": str(uuid4()),
                "selfie_base64": base64.b64encode(image).decode(),
            },
        )
    assert response.status_code == status
    assert response.json() == {"detail": detail}


def test_search_logs_zero_detection_diagnostics(monkeypatch, caplog):
    inference_lock = Lock()

    @contextmanager
    def active_consent_transaction():
        yield SimpleNamespace(execute=lambda *_: SimpleNamespace(fetchone=lambda: (1,)))

    def detect_faces_with_diagnostics(image):
        assert inference_lock.locked()
        return None, 1.25, {
            "image_width": image.shape[1],
            "image_height": image.shape[0],
            "inference_ms": 1.25,
            "raw_detection_count": 0,
            "valid_detection_count": 0,
            "confidence_scores": [],
            "max_confidence": None,
            "face_boxes": [],
        }

    monkeypatch.setenv("DEV_FACE_SERVICE_SECRET", "local-test-secret")
    monkeypatch.setattr("development.search.transaction", active_consent_transaction)
    worker = SimpleNamespace(
        detector=SimpleNamespace(detect_faces_with_diagnostics=detect_faces_with_diagnostics),
        inference_lock=inference_lock,
    )
    encoded, png = cv2.imencode(".png", np.zeros((24, 32, 3), dtype=np.uint8))
    assert encoded
    caplog.set_level("INFO", logger="development.search")

    with TestClient(create_app(worker)) as client:
        response = client.post(
            "/development/galleries/dev-gallery-test/search",
            headers={"x-dev-face-secret": "local-test-secret"},
            json={
                "participant_id": "dev-participant-test",
                "consent_id": str(uuid4()),
                "selfie_base64": base64.b64encode(png.tobytes()).decode(),
            },
        )

    assert response.status_code == 422
    assert response.json() == {"detail": "no_face"}
    messages = " ".join(record.getMessage() for record in caplog.records)
    assert "image_width': 32" in messages
    assert "image_height': 24" in messages
    assert "raw_detection_count': 0" in messages
    assert "valid_detection_count': 0" in messages
    assert "zero detections" in messages
    assert "base64" not in messages.lower()


def test_real_index_and_gallery_search():
    fixture = Path(os.getenv("DEV_FACE_TEST_FIXTURE", "/workspace/fixtures/synthetic-small.png")).read_bytes()
    suffix = uuid4().hex[:10]
    gallery_id = f"api-gallery-{suffix}"
    participant_id = f"api-participant-{suffix}"
    media_id = f"api-media-{suffix}"
    store = DevelopmentStore()
    store.create_gallery(gallery_id, "api-auth")
    store.create_participant(participant_id, "api-participant-auth")
    consent_id = store.grant_consent(participant_id, gallery_id, "dev-v1")
    os.environ["DEV_FACE_SERVICE_SECRET"] = "local-test-secret"
    app = create_app()
    with TestClient(app) as client:
        headers = {"x-dev-face-secret": "local-test-secret"}
        response = client.post(f"/development/galleries/{gallery_id}/media/{media_id}/index", headers=headers, json={"media_revision": 1, "image_base64": base64.b64encode(fixture).decode(), "authorization_ref": "api-auth", "participant_id": participant_id})
        assert response.status_code == 200, response.text
        result = client.post(f"/development/galleries/{gallery_id}/search", headers=headers, json={"participant_id": participant_id, "consent_id": consent_id, "selfie_base64": base64.b64encode(fixture).decode()})
        assert result.status_code == 200, result.text
        body = result.json()
        assert body["matches"]
        assert body["matches"][0]["media_id"] == media_id
        assert body["matches"][0]["media_revision"] == 1
        assert isinstance(body["matches"][0]["score"], float)
