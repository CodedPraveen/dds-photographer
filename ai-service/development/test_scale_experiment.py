from pathlib import Path

import numpy as np

from development import scale_experiment


def test_scale_experiment_returns_detector_metadata_without_embeddings(monkeypatch, tmp_path):
    image = tmp_path / "original.png"
    image.write_bytes(b"normalized-png")

    class Detector:
        def __init__(self, *_args):
            pass

        def detect_faces_with_diagnostics(self, prepared):
            assert prepared.shape == (12, 16, 3)
            return np.zeros((0, 15), dtype=np.float32), 4.5, {
                "image_width": 16,
                "image_height": 12,
                "inference_ms": 4.5,
                "raw_detection_count": 0,
                "valid_detection_count": 0,
                "confidence_scores": [],
                "max_confidence": None,
                "face_boxes": [],
            }

    monkeypatch.setattr(scale_experiment, "YuNetAdapter", Detector)
    monkeypatch.setattr(scale_experiment, "load_manifest", lambda _path: {"yunet": object()})
    monkeypatch.setattr(scale_experiment, "decode_and_preprocess", lambda _bytes: np.zeros((12, 16, 3), dtype=np.uint8))

    result = scale_experiment.run_experiment([("original", Path(image))], Path("manifest"), Path("models"))

    assert result == [{
        "label": "original",
        "image_width": 16,
        "image_height": 12,
        "inference_ms": 4.5,
        "raw_detection_count": 0,
        "valid_detection_count": 0,
        "confidence_scores": [],
        "max_confidence": None,
        "face_boxes": [],
    }]
