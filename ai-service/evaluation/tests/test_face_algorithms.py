import numpy as np
import pytest

from evaluation.face_algorithms import cosine_similarity, decode_and_preprocess, generate_embedding, validate_embedding
from evaluation.sface import SFaceError
from evaluation.yunet import DetectionConfig, YuNetAdapter


def test_cosine_similarity_matches_reference_calculation():
    left = np.array([1.0, 2.0, 3.0])
    right = np.array([3.0, 2.0, 1.0])
    expected = float(np.dot(left, right) / (np.linalg.norm(left) * np.linalg.norm(right)))
    assert cosine_similarity(left, right) == pytest.approx(expected)


def test_cosine_similarity_rejects_invalid_vectors():
    with pytest.raises(ValueError, match="shape"):
        cosine_similarity([1, 2], [1])
    with pytest.raises(ValueError, match="non-zero"):
        cosine_similarity([0, 0], [1, 0])


def test_embedding_helper_preserves_recognizer_output_and_timing():
    class Recognizer:
        def extract_embedding(self, image, detection):
            return np.r_[1.0, np.zeros(127)]

    embedding, elapsed = generate_embedding(Recognizer(), np.zeros((2, 2, 3), dtype=np.uint8), [1])
    assert embedding.shape == (128,)
    assert embedding[0] == 1.0
    assert not embedding.flags.writeable
    assert elapsed >= 0


@pytest.mark.parametrize("value", [np.zeros(127, dtype=np.float32), np.zeros(129, dtype=np.float32), np.full(128, np.nan), np.full(128, np.inf), np.zeros(128)])
def test_validate_embedding_rejects_malformed_outputs(value):
    with pytest.raises(SFaceError):
        validate_embedding(value)


def test_embedding_helper_rejects_malformed_recognizer_output():
    class Recognizer:
        def extract_embedding(self, image, detection):
            return np.ones(127, dtype=np.float32)

    embedding, _ = generate_embedding(Recognizer(), np.zeros((2, 2, 3), dtype=np.uint8), [1])
    assert embedding is None


def test_preprocess_helper_uses_existing_image_contract():
    with pytest.raises(Exception):
        decode_and_preprocess(b"not-an-image")


def test_yunet_diagnostics_report_counts_confidence_and_relative_box_size():
    class Detector:
        def setInputSize(self, size):
            assert size == (200, 100)

        def detect(self, image):
            assert image.shape == (100, 200, 3)
            return None, np.array([[10, 20, 50, 40, 20, 25, 45, 25, 32, 40, 22, 55, 48, 55, 0.95]], dtype=np.float32)

    adapter = object.__new__(YuNetAdapter)
    adapter.detector = Detector()
    rows, elapsed, diagnostics = adapter.detect_faces_with_diagnostics(np.zeros((100, 200, 3), dtype=np.uint8))

    assert rows.shape == (1, 15)
    assert elapsed >= 0
    assert diagnostics["image_width"] == 200
    assert diagnostics["image_height"] == 100
    assert diagnostics["raw_detection_count"] == 1
    assert diagnostics["valid_detection_count"] == 1
    assert diagnostics["confidence_scores"] == [pytest.approx(0.95)]
    assert diagnostics["max_confidence"] == pytest.approx(0.95)
    assert diagnostics["face_boxes"] == [{
        "width": 50.0,
        "height": 40.0,
        "width_fraction": pytest.approx(0.25),
        "height_fraction": pytest.approx(0.4),
        "area_fraction": pytest.approx(0.1),
        "confidence": pytest.approx(0.95),
    }]


def test_multi_scale_detection_maps_coordinates_and_removes_overlaps():
    class Detector:
        def setInputSize(self, size):
            pass

        def detect(self, image):
            height, width = image.shape[:2]
            return None, np.array([[10, 10, width // 4, height // 4, 10, 10, 20, 10, 15, 20, 11, 25, 19, 25, 0.9]], dtype=np.float32)

    adapter = object.__new__(YuNetAdapter)
    adapter.detector = Detector()
    image = np.zeros((100, 200, 3), dtype=np.uint8)
    rows, diagnostics = adapter.detect_multi_scale(image, DetectionConfig(strategy="pyramid", pyramid_scales=(1.0, 2.0)))
    assert rows.shape == (1, 15)
    assert rows[0, 14] == pytest.approx(0.9)
    assert diagnostics["scales_processed"] == 2
    assert diagnostics["duplicates_removed"] == 1


def test_detection_config_rejects_unbounded_tile_overlap():
    with pytest.raises(ValueError):
        DetectionConfig(strategy="tiled", tile_overlap=1)
