from __future__ import annotations

import math
import time
from pathlib import Path

import numpy as np

from .artifacts import Artifact, verify_artifact
from .images import ImageError, load_png, validate_bgr


class YuNetError(RuntimeError):
    pass


def validate_face_rows(faces) -> np.ndarray | None:
    """Validate OpenCV's xywh, five landmark pairs and confidence matrix."""
    if faces is None:
        return None
    try:
        rows = np.asarray(faces)
        if rows.ndim != 2 or rows.shape[1] != 15 or rows.dtype.kind not in "fiu":
            raise ValueError
        if (rows[:, 14] < 0).any() or (rows[:, 14] > 1).any():
            raise ValueError
        with np.errstate(over="ignore", invalid="ignore"):
            rows = np.ascontiguousarray(rows, dtype=np.float32)
    except (TypeError, ValueError, OverflowError):
        raise YuNetError("invalid face detector output") from None
    if not np.isfinite(rows).all() or (rows[:, 2:4] <= 0).any():
        raise YuNetError("invalid face detector output")
    return rows


class YuNetAdapter:
    def __init__(self, artifact: Artifact, model_dir: Path, confidence: float = 0.9, cv2_module=None):
        if isinstance(confidence, bool) or not isinstance(confidence, (int, float)) or not math.isfinite(confidence) or not 0 <= confidence <= 1:
            raise YuNetError("YuNet confidence must be finite and within [0, 1]")
        self._path = verify_artifact(artifact, model_dir)
        try:
            cv2 = cv2_module or __import__("cv2")
        except ImportError:
            raise YuNetError("OpenCV evaluation dependency is not installed") from None
        started = time.perf_counter()
        try:
            self.detector = cv2.FaceDetectorYN.create(str(self._path), "", (320, 320), confidence, 0.3, 5000, cv2.dnn.DNN_BACKEND_OPENCV, cv2.dnn.DNN_TARGET_CPU)
        except Exception:
            raise YuNetError("YuNet model initialization failed") from None
        self.model_load_ms = (time.perf_counter() - started) * 1000

    def detect(self, image_path: Path) -> tuple[int, float, float]:
        try:
            image = load_png(image_path)
        except ImageError:
            raise YuNetError("YuNet image reading or validation failed") from None
        return self.detect_image(image)

    def detect_image(self, image):
        faces, latency = self.detect_faces(image)
        count = 0 if faces is None else len(faces)
        confidence = 0.0 if count == 0 else float(faces[:, 14].max())
        return count, confidence, latency

    def detect_faces(self, image: np.ndarray) -> tuple[np.ndarray | None, float]:
        try:
            image = validate_bgr(image)
        except ImageError:
            raise YuNetError("invalid image") from None
        height, width = image.shape[:2]
        try:
            self.detector.setInputSize((width, height))
            started = time.perf_counter()
            _, faces = self.detector.detect(image)
        except Exception:
            raise YuNetError("YuNet inference failed") from None
        latency = (time.perf_counter() - started) * 1000
        return validate_face_rows(faces), latency

