import cv2
import numpy as np
from fastapi.testclient import TestClient

from evaluation.engine import EvaluationImage, FaceProcessingEngine
from evaluation.indexing import IndexingWorker
from evaluation.phase4_prototype import NOTICE_VERSION, SESSION_COOKIE, Phase4Prototype, create_app
from evaluation.tests.test_engine import FIXTURE, ROOT, png
from evaluation.tests.test_indexing_postgres import store
from evaluation.tests.test_postgres_persistence import database


def test_synthetic_visitor_flow_uses_phase3_index_and_gallery_media(store):
    repo, gallery, other = store
    portrait = cv2.imdecode(np.frombuffer(FIXTURE.read_bytes(), dtype=np.uint8), cv2.IMREAD_UNCHANGED)
    portrait = cv2.resize(portrait, (320, 320), interpolation=cv2.INTER_AREA)
    query = png(portrait)
    group = png(np.concatenate([portrait, portrait], axis=1))
    engine = FaceProcessingEngine(ROOT / "models.json", ROOT / "models")
    repo.register_media(gallery, "synthetic-group", EvaluationImage(group, True), synthetic=True)
    repo.enqueue(gallery, "synthetic-group", engine.recognition_model)
    assert IndexingWorker(engine, repo).run_once()
    prototype = Phase4Prototype(engine, threshold=.363)
    token = prototype.issue_session(gallery, "synthetic-visitor", synthetic=True, adult_fixture=True)
    with TestClient(create_app(prototype), base_url="http://127.0.0.1",
                    client=("127.0.0.1", 30000), cookies={SESSION_COOKIE: token}) as client:
        assert client.get(f"/prototype/{gallery}").status_code == 200
        assert client.post(f"/prototype/{gallery}/consent", json={
            "accepted": True, "notice_version": NOTICE_VERSION}).status_code == 200
        uploaded = client.post(f"/prototype/{gallery}/selfie", content=query,
                               headers={"Content-Type": "image/png"}).json()
        assert uploaded["status"] == "ready_to_search"
        result = client.post(f"/prototype/{gallery}/search", json={}).json()
        assert result["status"] == "matches" and result["total_photographs"] == 1
        assert result["results"] == [{"media_id": "synthetic-group", "matching_face_count": 2}]
        media = client.get(f"/prototype/{gallery}/media/synthetic-group")
        assert media.status_code == 200 and media.content == group
        assert media.headers["cache-control"] == "no-store"
        assert client.get(f"/prototype/{other}/media/synthetic-group").status_code == 403
        assert client.post(f"/prototype/{gallery}/withdraw").status_code == 200
        assert client.get(f"/prototype/{gallery}/media/synthetic-group").status_code == 403
        assert prototype.sessions[token].pending is None
