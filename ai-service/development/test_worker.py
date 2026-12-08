from pathlib import Path
import os
from uuid import uuid4

from development.store import DevelopmentStore
from development.worker import DevelopmentFaceWorker


def test_worker_persists_real_faces_and_model_identity():
    fixture = Path(os.getenv("DEV_FACE_TEST_FIXTURE", "/workspace/fixtures/synthetic-small.png"))
    image = fixture.read_bytes()
    suffix = uuid4().hex[:10]
    gallery_id = f"worker-gallery-{suffix}"
    participant_id = f"worker-participant-{suffix}"
    media_id = f"worker-media-{suffix}"
    store = DevelopmentStore()
    store.create_gallery(gallery_id, "worker-auth")
    store.create_participant(participant_id, "worker-participant-auth")
    store.grant_consent(participant_id, gallery_id, "dev-v1")
    store.register_media(gallery_id, media_id, 1, image, authorization_ref="worker-auth", model=("sface", "2021dec"))
    worker = DevelopmentFaceWorker(Path("/evaluation/evaluation/models.json"), Path("/evaluation/evaluation/models"), store)
    result = worker.process(gallery_id, media_id, 1, participant_id=participant_id)
    assert result["face_count"] >= 1
    assert result["model_id"] == "sface"
    assert result["model_version"] == "2021dec"
