from contextlib import contextmanager
from threading import Lock

import numpy as np
import pytest

from development import search as search_module
from development.search import DevelopmentSearch, _resize_for_fallback
from evaluation.yunet import YuNetError


def _rows(count):
    if not count:
        return None
    rows = np.zeros((count, 15), dtype=np.float32)
    rows[:, 2] = 100
    rows[:, 3] = 120
    rows[:, 14] = 0.95
    return rows


class _Detector:
    def __init__(self, outcomes):
        self.outcomes = list(outcomes)
        self.shapes = []

    def detect_faces_with_diagnostics(self, image):
        self.shapes.append(tuple(image.shape[:2]))
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        rows = _rows(outcome)
        return rows, 1.0, {"image_width": image.shape[1], "image_height": image.shape[0]}


@contextmanager
def _transactions():
    calls = {"count": 0}

    class Cursor:
        def execute(self, *_args):
            return self

        def fetchone(self):
            return (1,)

        def fetchall(self):
            return []

    cursor = Cursor()
    calls["count"] += 1
    yield type("Database", (), {"execute": cursor.execute})()


def _make_search(monkeypatch, detector, image_shape=(1152, 864, 3)):
    monkeypatch.setattr(search_module, "transaction", _transactions)
    monkeypatch.setattr(
        search_module,
        "decode_and_preprocess",
        lambda _image: np.zeros(image_shape, dtype=np.uint8),
    )
    monkeypatch.setattr(
        search_module,
        "generate_embedding",
        lambda *_args: (np.ones(128, dtype=np.float32), 0.1),
    )
    worker = type("Worker", (), {"detector": detector, "inference_lock": Lock(), "recognizer": object()})()
    return DevelopmentSearch(worker)


def _run(search):
    return search.search("gallery", "participant", "consent", b"image", model=("sface", "2021dec"))


def test_original_detection_succeeds_without_resizing(monkeypatch):
    detector = _Detector([1])
    result = _run(_make_search(monkeypatch, detector))
    assert result["matches"] == []
    assert detector.shapes == [(1152, 864)]


def test_zero_faces_retries_at_maximum_edge_640_and_succeeds(monkeypatch):
    detector = _Detector([0, 1])
    result = _run(_make_search(monkeypatch, detector))
    assert result["matches"] == []
    assert detector.shapes == [(1152, 864), (640, 480)]


def test_zero_faces_after_fallback_preserves_no_face(monkeypatch):
    detector = _Detector([0, 0])
    with pytest.raises(ValueError, match="^no_face$"):
        _run(_make_search(monkeypatch, detector))
    assert detector.shapes == [(1152, 864), (640, 480)]


def test_original_multiple_faces_preserves_single_face_required(monkeypatch):
    detector = _Detector([2])
    with pytest.raises(ValueError, match="^single_face_required$"):
        _run(_make_search(monkeypatch, detector))
    assert detector.shapes == [(1152, 864)]


def test_fallback_multiple_faces_preserves_single_face_required(monkeypatch):
    detector = _Detector([0, 2])
    with pytest.raises(ValueError, match="^single_face_required$"):
        _run(_make_search(monkeypatch, detector))
    assert detector.shapes == [(1152, 864), (640, 480)]


def test_detector_exception_preserves_yunet_error(monkeypatch):
    detector = _Detector([YuNetError("native detector failed")])
    with pytest.raises(YuNetError):
        _run(_make_search(monkeypatch, detector))
    assert detector.shapes == [(1152, 864)]


def test_fallback_resize_preserves_aspect_ratio_and_maximum_edge():
    resized = _resize_for_fallback(np.zeros((2309, 1732, 3), dtype=np.uint8))
    assert resized.shape[:2] == (640, 480)
    assert max(resized.shape[:2]) == 640
    assert resized.shape[0] / resized.shape[1] == pytest.approx(2309 / 1732, rel=0.002)
