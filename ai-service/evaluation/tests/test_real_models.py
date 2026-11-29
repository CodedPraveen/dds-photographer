from pathlib import Path

import cv2
import numpy as np

from evaluation.artifacts import load_manifest, verify_artifact
from evaluation.sface import SFaceAdapter
from evaluation.yunet import YuNetAdapter


ROOT = Path(__file__).parents[1]


def test_pinned_models_initialize_and_run_real_inference():
    models = load_manifest(ROOT / "models.json")
    model_dir = ROOT / "models"
    for artifact in models.values():
        verify_artifact(artifact, model_dir, strict_onnx=True)

    yunet = YuNetAdapter(models["yunet"], model_dir)
    sface = SFaceAdapter(models["sface"], model_dir)
    image = np.zeros((256, 256, 3), dtype=np.uint8)

    count, confidence, latency = yunet.detect_image(image)
    assert count == 0
    assert confidence == 0.0
    assert latency >= 0

    detection = np.array([40, 40, 176, 176, 80, 90, 170, 90, 125, 130, 95, 175, 155, 175, 0.99], dtype=np.float32)
    embedding = sface.extract_embedding(image, detection)
    assert embedding.shape == (128,)
    assert np.isfinite(embedding).all()
    assert np.linalg.norm(embedding) > 0
    assert sface.cosine_similarity(embedding, embedding) > 0.999
    assert yunet.model_load_ms >= 0 and sface.model_load_ms >= 0
