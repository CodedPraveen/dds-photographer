from evaluation.engine import EvaluationImage
from evaluation.phase3_search import Phase3GallerySearch, SearchConfig
from evaluation.tests.test_indexing_postgres import IMAGE, MODEL, VECTOR, prepare, scan, detection, store
from evaluation.tests.test_postgres_persistence import database
from evaluation.tests.test_engine import FIXTURE, ROOT, png
from evaluation.engine import FaceProcessingEngine
from evaluation.indexing import IndexingWorker
import cv2
import numpy as np


class QueryEngine:
    recognition_model = MODEL

    def scan(self, query):
        return scan(detection(0, (1, 1, 10, 10), VECTOR))


def test_gallery_ranking_grouping_pagination_and_lifecycle(store):
    repo, gallery, other = store
    prepare(store)
    repo.finish(repo.claim(MODEL), scan(
        detection(0, (1, 1, 5, 5), VECTOR),
        detection(1, (7, 1, 5, 5), VECTOR)), 1)
    repo.register_media(gallery, "synthetic-second", IMAGE, synthetic=True)
    repo.enqueue(gallery, "synthetic-second", MODEL)
    repo.finish(repo.claim(MODEL), scan(detection(0, (2, 2, 6, 6), VECTOR)), 1)
    repo.register_media(other, "synthetic-secret", IMAGE, synthetic=True)
    repo.enqueue(other, "synthetic-secret", MODEL)
    repo.finish(repo.claim(MODEL), scan(detection(0, (1, 1, 5, 5), VECTOR)), 1)
    service = Phase3GallerySearch(QueryEngine())
    query = EvaluationImage(b"synthetic-query", True)
    config = SearchConfig(MODEL, .5, limit=1)
    first_page = service.search(gallery, query, config)
    assert first_page["total_photographs"] == 2
    assert first_page["results"][0]["media_id"] == "synthetic-photo"
    assert first_page["results"][0]["matching_face_count"] == 2
    assert len(first_page["results"][0]["faces"]) == 2
    assert "synthetic-secret" not in str(first_page)
    assert "embedding" not in str(first_page)
    second_page = service.search(gallery, query, SearchConfig(MODEL, .5, limit=1, offset=1))
    assert [x["media_id"] for x in second_page["results"]] == ["synthetic-second"]
    assert service.search(gallery, query, SearchConfig(MODEL, .5, offset=5))["total_photographs"] == 2
    assert service.search(gallery, query, SearchConfig(MODEL, 1))["total_photographs"] == 2
    repo.delete_media(gallery, "synthetic-photo")
    assert service.search(gallery, query, SearchConfig(MODEL, .5))["total_photographs"] == 1
    repo.delete_gallery(gallery)
    assert service.search(gallery, query, SearchConfig(MODEL, .5))["results"] == []


def test_pending_failed_and_incompatible_records_are_not_returned(store):
    repo, gallery, _ = store
    prepare(store)
    service = Phase3GallerySearch(QueryEngine())
    query = EvaluationImage(b"synthetic-query", True)
    assert service.search(gallery, query, SearchConfig(MODEL, 0))["results"] == []
    repo.finish(repo.claim(MODEL), scan(detection(0, (1, 1, 5, 5), VECTOR)), 1)
    assert len(service.search(gallery, query, SearchConfig(MODEL, 0))["results"]) == 1
    repo.enqueue(gallery, "synthetic-photo", MODEL, request_key="again", max_attempts=1)
    assert service.search(gallery, query, SearchConfig(MODEL, 0))["results"] == []
    repo.delete_media(gallery, "synthetic-photo")
    assert service.search(gallery, query, SearchConfig(MODEL, 0))["results"] == []


def test_pinned_engine_indexes_and_searches_synthetic_group(store):
    repo, gallery, other = store
    portrait = cv2.imdecode(np.frombuffer(FIXTURE.read_bytes(), dtype=np.uint8), cv2.IMREAD_UNCHANGED)
    portrait = cv2.resize(portrait, (320, 320), interpolation=cv2.INTER_AREA)
    group = png(np.concatenate([portrait, portrait], axis=1))
    query = EvaluationImage(png(portrait), True)
    engine = FaceProcessingEngine(ROOT / "models.json", ROOT / "models")
    repo.register_media(gallery, "synthetic-group", EvaluationImage(group, True), synthetic=True)
    repo.enqueue(gallery, "synthetic-group", engine.recognition_model)
    assert IndexingWorker(engine, repo).run_once()
    result = Phase3GallerySearch(engine).search(gallery, query, SearchConfig(engine.recognition_model, .363))
    assert result["total_photographs"] == 1
    assert result["results"][0]["media_id"] == "synthetic-group"
    assert result["results"][0]["matching_face_count"] == 2
    assert Phase3GallerySearch(engine).search(other, query, SearchConfig(engine.recognition_model, .363))["results"] == []
