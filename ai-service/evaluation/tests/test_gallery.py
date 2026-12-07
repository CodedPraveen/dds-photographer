import os

import cv2
import numpy as np
import pytest

from evaluation.artifacts import load_manifest
from evaluation.engine import EvaluationImage, FaceProcessingEngine, ProcessingCode
from evaluation.gallery import GalleryEmbeddingIndex, GalleryPhoto, MediaMatch
from evaluation.tests.test_engine import FIXTURE, ROOT, adapters, bgr, engine
from evaluation.tests.test_harness import FACE_ROW


OTHER_FACE = [FACE_ROW[0] + 10, *FACE_ROW[1:]]
FIRST, SECOND = np.eye(2, 128, dtype=np.float32)


def test_scan_batch_handles_zero_one_and_multiple_faces(engine, adapters, bgr, monkeypatch):
    detector, recognizer = adapters
    rows = iter([None, [FACE_ROW], [FACE_ROW, OTHER_FACE]])
    vectors = iter([FIRST, FIRST, SECOND])
    monkeypatch.setattr(detector.detector, "detect", lambda _: (1, next(rows)))
    monkeypatch.setattr(recognizer.recognizer, "feature", lambda _: next(vectors))

    blank, single, group = engine.scan_batch([EvaluationImage(bgr, True)] * 3)

    assert [result.code for result in (blank, single, group)] == [
        ProcessingCode.NO_FACE, ProcessingCode.OK, ProcessingCode.OK,
    ]
    assert [result.face_count for result in (blank, single, group)] == [0, 1, 2]
    assert blank.faces == ()
    assert [face.face_index for face in group.faces] == [0, 1]
    assert group.faces[0].detection == pytest.approx(FACE_ROW)
    assert group.faces[1].detection == pytest.approx(OTHER_FACE)
    for face, expected in zip(group.faces, [FIRST, SECOND], strict=True):
        assert face.code == ProcessingCode.OK
        assert face.embedding.shape == (128,)
        np.testing.assert_array_equal(face.embedding, expected)
        assert not face.embedding.flags.writeable
    assert not np.shares_memory(group.faces[0].embedding, group.faces[1].embedding)


def test_scan_rejects_unauthorized_invalid_and_failed_detection(engine, adapters, bgr):
    detector, _ = adapters
    detector.detector.rows = [FACE_ROW[:-1]]
    results = engine.scan_batch([
        EvaluationImage(bgr), EvaluationImage(b"broken", True), EvaluationImage(bgr, True),
    ])
    assert [result.code for result in results] == [
        ProcessingCode.UNAUTHORIZED, ProcessingCode.INVALID_IMAGE, ProcessingCode.DETECTION_FAILED,
    ]
    assert all(result.face_count is None and result.faces == () for result in results)


def test_scan_continues_after_invalid_vector_and_inference_failure(engine, adapters, bgr, monkeypatch):
    detector, recognizer = adapters
    detector.detector.rows = [FACE_ROW, OTHER_FACE, FACE_ROW]
    vectors = iter([np.ones(127), RuntimeError("inference failure"), SECOND])

    def feature(_):
        value = next(vectors)
        if isinstance(value, Exception):
            raise value
        return value

    monkeypatch.setattr(recognizer.recognizer, "feature", feature)
    result = engine.scan(EvaluationImage(bgr, True))
    assert result.code == ProcessingCode.OK
    assert [face.code for face in result.faces] == [
        ProcessingCode.EMBEDDING_FAILED, ProcessingCode.EMBEDDING_FAILED, ProcessingCode.OK,
    ]
    assert result.faces[0].embedding is None and result.faces[1].embedding is None
    np.testing.assert_array_equal(result.faces[2].embedding, SECOND)

    monkeypatch.setattr(recognizer.recognizer, "feature", lambda _: np.zeros(128))
    assert engine.scan(EvaluationImage(bgr, True)).code == ProcessingCode.EMBEDDING_FAILED


def test_index_matches_only_requested_gallery_and_returns_best_score_per_media(engine, adapters, bgr, monkeypatch):
    detector, recognizer = adapters
    engine._recognition_artifact = load_manifest(ROOT / "models.json")["sface"]
    index = GalleryEmbeddingIndex(engine)
    selfie = EvaluationImage(bgr, True)
    vectors = iter([SECOND, FIRST, FIRST + SECOND, FIRST])
    monkeypatch.setattr(recognizer.recognizer, "feature", lambda _: next(vectors))

    detector.detector.rows = [FACE_ROW, OTHER_FACE]
    assert index.index_batch("first", [GalleryPhoto("group", selfie)]) == (ProcessingCode.OK,)
    detector.detector.rows = [FACE_ROW]
    index.index_batch("first", [GalleryPhoto("solo", selfie)])
    index.index_batch("second", [GalleryPhoto("group", selfie)])

    stored = index._galleries["first"]["group"]
    assert [(face.gallery_id, face.media_id, face.face_index) for face in stored] == [
        ("first", "group", 0), ("first", "group", 1),
    ]
    assert all((face.model_id, face.model_version) == ("sface", "2021dec") for face in stored)

    monkeypatch.setattr(recognizer.recognizer, "feature", lambda _: SECOND)
    assert index.match("first", selfie).matches == (
        MediaMatch("group", 1.0), MediaMatch("solo", pytest.approx(2 ** -0.5)),
    )
    assert index.match("first", selfie, threshold=0.8).matches == (MediaMatch("group", 1.0),)
    assert index.match("second", selfie).matches == ()
    assert index.match("missing", selfie).matches == ()
    with pytest.raises(ValueError, match="threshold"):
        index.match("first", selfie, threshold=float("nan"))

    detector.detector.rows = [FACE_ROW, OTHER_FACE]
    assert index.match("first", selfie).code == ProcessingCode.MULTIPLE_FACES

    detector.detector.rows = None
    assert index.index_batch("first", [GalleryPhoto("group", selfie)]) == (ProcessingCode.NO_FACE,)
    detector.detector.rows = [FACE_ROW]
    assert index.match("first", selfie).matches == (MediaMatch("solo", pytest.approx(2 ** -0.5)),)


@pytest.mark.skipif(os.getenv("DDS_EVALUATION_ISOLATED") != "1", reason="requires the isolated evaluation container")
def test_pinned_models_scan_and_match_synthetic_gallery():
    engine = FaceProcessingEngine(ROOT / "models.json", ROOT / "models")
    index = GalleryEmbeddingIndex(engine)
    portrait = cv2.imdecode(np.frombuffer(FIXTURE.read_bytes(), dtype=np.uint8), cv2.IMREAD_UNCHANGED)
    portrait = cv2.resize(portrait, (320, 320), interpolation=cv2.INTER_AREA)
    group = EvaluationImage(np.concatenate([portrait, portrait], axis=1), True)
    scan = engine.scan(group)
    assert scan.face_count == 2
    assert all(face.code == ProcessingCode.OK and face.embedding.shape == (128,) for face in scan.faces)
    assert index.index_batch("synthetic", [GalleryPhoto("group", group)]) == (ProcessingCode.OK,)
    assert [match.media_id for match in index.match("synthetic", EvaluationImage(portrait, True)).matches] == ["group"]
