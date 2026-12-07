import os

import cv2
import numpy as np
import pytest

psycopg = pytest.importorskip("psycopg")

from evaluation.artifacts import load_manifest
from evaluation.engine import EvaluationImage, FaceProcessingEngine, ProcessingCode
from evaluation.gallery import GalleryFaceRecord, GalleryPhoto, MediaMatch
from evaluation.gallery_search import EvaluationGallerySearch
from evaluation.postgres import connect
from evaluation.sface import SFaceAdapter
from evaluation.tests.test_engine import FIXTURE, ROOT, adapters, bgr, engine
from evaluation.tests.test_gallery import FIRST, OTHER_FACE, SECOND
from evaluation.tests.test_harness import FACE_ROW
from evaluation.tests.test_postgres_persistence import (
    GALLERY, MEDIA, OTHER_GALLERY, OTHER_MEDIA, database, face, repository,
)


@pytest.fixture
def search(engine):
    engine._recognition_artifact = load_manifest(ROOT / "models.json")["sface"]
    return EvaluationGallerySearch(engine)


def test_gallery_search_scores_best_face_and_filters_gallery_and_model(
    search, repository, adapters, bgr, monkeypatch,
):
    detector, recognizer = adapters
    detections = iter([[FACE_ROW, OTHER_FACE, FACE_ROW], [FACE_ROW], [FACE_ROW]])
    vectors = iter([FIRST, SECOND, np.zeros(128), FIRST + SECOND, FIRST])
    monkeypatch.setattr(detector.detector, "detect", lambda _: (1, next(detections)))
    monkeypatch.setattr(recognizer.recognizer, "feature", lambda _: next(vectors))
    image = EvaluationImage(bgr, True)

    assert search.index_batch(GALLERY, [
        GalleryPhoto(MEDIA, image), GalleryPhoto(OTHER_MEDIA, image),
    ]) == (ProcessingCode.OK, ProcessingCode.OK)
    assert search.index_batch(OTHER_GALLERY, [GalleryPhoto(MEDIA, image)]) == (ProcessingCode.OK,)
    # This isolated gallery must not contribute even though it has the same media ID.
    same_photo = [record for record in repository.load_gallery(GALLERY) if record.media_id == MEDIA]
    assert [record.code for record in same_photo] == [
        ProcessingCode.OK, ProcessingCode.OK, ProcessingCode.EMBEDDING_FAILED,
    ]
    assert same_photo[-1].embedding is None
    repository.save_media(GALLERY, "synthetic-old-model", [
        face(media="synthetic-old-model", position=1, version="earlier"),
    ])

    monkeypatch.setattr(detector.detector, "detect", lambda _: (1, [FACE_ROW]))
    monkeypatch.setattr(recognizer.recognizer, "feature", lambda _: SECOND)
    assert search.match(GALLERY, image).matches == (
        MediaMatch(MEDIA, 1.0), MediaMatch(OTHER_MEDIA, pytest.approx(2 ** -0.5)),
    )
    assert search.match(GALLERY, image, threshold=0.8).matches == (MediaMatch(MEDIA, 1.0),)
    assert search.match(OTHER_GALLERY, image).matches == ()
    monkeypatch.setattr(detector.detector, "detect", lambda _: (1, [FACE_ROW, OTHER_FACE]))
    result = search.match(GALLERY, image)
    assert result.code == ProcessingCode.MULTIPLE_FACES and result.matches == ()


def test_rescan_preserves_invalid_and_detection_failures_then_deletes_on_zero_faces(
    search, repository, adapters, bgr,
):
    detector, _ = adapters
    image = EvaluationImage(bgr, True)
    detector.detector.rows = [FACE_ROW]
    assert search.index_batch(GALLERY, [GalleryPhoto(MEDIA, image)]) == (ProcessingCode.OK,)
    existing = repository.load_gallery(GALLERY)
    assert len(existing) == 1

    assert search.index_batch(GALLERY, [GalleryPhoto(MEDIA, EvaluationImage(b"bad", True))]) == (
        ProcessingCode.INVALID_IMAGE,
    )
    detector.detector.rows = [FACE_ROW[:-1]]
    assert search.index_batch(GALLERY, [GalleryPhoto(MEDIA, image)]) == (ProcessingCode.DETECTION_FAILED,)
    assert repository.load_gallery(GALLERY) == existing
    np.testing.assert_array_equal(repository.load_gallery(GALLERY)[0].embedding, existing[0].embedding)

    detector.detector.rows = None
    assert search.index_batch(GALLERY, [GalleryPhoto(MEDIA, image)]) == (ProcessingCode.NO_FACE,)
    assert repository.load_gallery(GALLERY) == ()


def test_database_error_rolls_back_service_replacement(search, repository, adapters, bgr, monkeypatch):
    detector, recognizer = adapters
    image = EvaluationImage(bgr, True)
    detector.detector.rows = [FACE_ROW]
    monkeypatch.setattr(recognizer.recognizer, "feature", lambda _: FIRST)
    search.index_batch(GALLERY, [GalleryPhoto(MEDIA, image)])
    with connect() as connection:
        connection.execute("""
            ALTER TABLE ai_private.evaluation_face_records
            ADD CONSTRAINT evaluation_test_single_face CHECK (face_index = 0)
        """)
    try:
        detector.detector.rows = [FACE_ROW, OTHER_FACE]
        monkeypatch.setattr(recognizer.recognizer, "feature", lambda _: SECOND)
        with pytest.raises(psycopg.errors.CheckViolation, match="evaluation_test_single_face"):
            search.index_batch(GALLERY, [GalleryPhoto(MEDIA, image)])
        stored, = repository.load_gallery(GALLERY)
        np.testing.assert_array_equal(stored.embedding, FIRST)
    finally:
        with connect() as connection:
            connection.execute("""
                ALTER TABLE ai_private.evaluation_face_records
                DROP CONSTRAINT evaluation_test_single_face
            """)


def test_native_exact_threshold_and_order_match_python_oracle(repository):
    records = (
        face(position=1), face(position=0),
        GalleryFaceRecord(GALLERY, OTHER_MEDIA, 0, "sface", "2021dec", ProcessingCode.OK, SECOND),
    )
    repository.save_media(GALLERY, MEDIA, records[:2])
    repository.save_media(GALLERY, OTHER_MEDIA, records[2:])
    expected = {}
    for record in records:
        score = SFaceAdapter.cosine_similarity(FIRST, record.embedding)
        expected[record.media_id] = max(score, expected.get(record.media_id, -1.0))
    assert repository.search(GALLERY, ("sface", "2021dec"), FIRST, 0.0) == tuple(
        MediaMatch(media_id, score) for media_id, score in sorted(expected.items(), key=lambda pair: -pair[1])
    )
    assert repository.search(GALLERY, ("sface", "2021dec"), FIRST, 1e-9) == (MediaMatch(MEDIA, 1.0),)


def test_global_hnsw_can_underfill_after_gallery_filter(repository):
    repository.save_media(GALLERY, MEDIA, [face(position=1)])
    repository.save_media(OTHER_GALLERY, MEDIA, [face(gallery=OTHER_GALLERY)])
    assert repository.search(GALLERY, ("sface", "2021dec"), FIRST, 0.0) == (MediaMatch(MEDIA, 0.0),)
    with connect() as connection:
        connection.execute("SET LOCAL enable_seqscan = off")
        connection.execute("SET LOCAL enable_sort = off")
        connection.execute("SET LOCAL hnsw.ef_search = 1")
        connection.execute("SET LOCAL hnsw.iterative_scan = off")
        sql = """
            SELECT media_id FROM ai_private.evaluation_face_records
            WHERE gallery_id = %s AND model_id = 'sface' AND model_version = '2021dec'
              AND processing_status = 'ok' AND embedding IS NOT NULL
            ORDER BY embedding OPERATOR(ai_private.<=>) %s::real[]::ai_private.vector(128)
            LIMIT 1
        """
        params = (GALLERY, FIRST.tolist())
        plan = connection.execute("EXPLAIN (FORMAT JSON) " + sql, params).fetchone()[0]
        assert plan[0]["Plan"]["Plans"][0]["Index Name"] == "evaluation_face_records_cosine_hnsw"
        assert connection.execute(sql, params).fetchall() == []


def test_batch_database_failure_commits_earlier_media_and_preserves_failed_media(
    search, repository, adapters, bgr, monkeypatch,
):
    detector, recognizer = adapters
    image = EvaluationImage(bgr, True)
    repository.save_media(GALLERY, MEDIA, [face()])
    repository.save_media(GALLERY, OTHER_MEDIA, [face(media=OTHER_MEDIA)])
    detections = iter([[FACE_ROW], [FACE_ROW, OTHER_FACE]])
    monkeypatch.setattr(detector.detector, "detect", lambda _: (1, next(detections)))
    monkeypatch.setattr(recognizer.recognizer, "feature", lambda _: SECOND)
    with connect() as connection:
        connection.execute("""
            ALTER TABLE ai_private.evaluation_face_records ADD CONSTRAINT evaluation_test_batch
            CHECK (media_id <> 'synthetic-other-photo' OR face_index = 0)
        """)
    try:
        with pytest.raises(psycopg.errors.CheckViolation, match="evaluation_test_batch"):
            search.index_batch(GALLERY, [GalleryPhoto(MEDIA, image), GalleryPhoto(OTHER_MEDIA, image)])
        records = {record.media_id: record for record in repository.load_gallery(GALLERY)}
        np.testing.assert_array_equal(records[MEDIA].embedding, SECOND)
        np.testing.assert_array_equal(records[OTHER_MEDIA].embedding, FIRST)
    finally:
        with connect() as connection:
            connection.execute("ALTER TABLE ai_private.evaluation_face_records DROP CONSTRAINT evaluation_test_batch")


@pytest.mark.skipif(os.getenv("DDS_EVALUATION_ISOLATED") != "1", reason="requires the isolated evaluation container")
def test_pinned_models_index_synthetic_group_and_match_after_restart(repository):
    portrait = cv2.imdecode(np.frombuffer(FIXTURE.read_bytes(), dtype=np.uint8), cv2.IMREAD_UNCHANGED)
    portrait = cv2.resize(portrait, (320, 320), interpolation=cv2.INTER_AREA)
    group = EvaluationImage(np.concatenate([portrait, portrait], axis=1), True)
    selfie = EvaluationImage(portrait, True)
    search = EvaluationGallerySearch(FaceProcessingEngine(ROOT / "models.json", ROOT / "models"))
    assert search.index_batch(GALLERY, [GalleryPhoto(MEDIA, group)]) == (ProcessingCode.OK,)
    assert len(repository.load_gallery(GALLERY)) == 2
    del search

    restarted = EvaluationGallerySearch(FaceProcessingEngine(ROOT / "models.json", ROOT / "models"))
    result = restarted.match(GALLERY, selfie)
    assert result.code == ProcessingCode.OK
    match, = result.matches
    assert match.media_id == MEDIA and match.score >= 0.363
    assert restarted.match(OTHER_GALLERY, selfie).matches == ()
