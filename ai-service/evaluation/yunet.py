from __future__ import annotations

import math
import time
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import cv2

from .artifacts import Artifact, verify_artifact
from .images import ImageError, load_png, validate_bgr


class YuNetError(RuntimeError):
    pass


@dataclass(frozen=True)
class DetectionConfig:
    strategy: str = "original"
    pyramid_scales: tuple[float, ...] = (1.0, 1.5, 2.0)
    tile_size: int = 1280
    tile_overlap: float = 0.2
    nms_iou: float = 0.35

    def __post_init__(self):
        if self.strategy not in {"original", "pyramid", "tiled", "combined"}:
            raise ValueError("unsupported detection strategy")
        if not self.pyramid_scales or any(scale <= 0 for scale in self.pyramid_scales):
            raise ValueError("pyramid scales must be positive")
        if self.tile_size <= 0 or not 0 <= self.tile_overlap < 1 or not 0 < self.nms_iou <= 1:
            raise ValueError("invalid detection configuration")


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
        faces, latency, _ = self.detect_faces_with_diagnostics(image)
        return faces, latency

    def detect_faces_with_diagnostics(self, image: np.ndarray):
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
        raw_count = 0
        if faces is not None:
            try:
                candidate = np.asarray(faces)
                raw_count = int(candidate.shape[0]) if candidate.ndim == 2 else len(candidate)
            except (TypeError, ValueError, OverflowError):
                raw_count = 0
        valid_faces = validate_face_rows(faces)
        height, width = image.shape[:2]
        confidence_scores = [] if valid_faces is None else [float(value) for value in valid_faces[:, 14]]
        face_boxes = [] if valid_faces is None else [
            {
                "width": float(row[2]),
                "height": float(row[3]),
                "width_fraction": float(row[2] / width),
                "height_fraction": float(row[3] / height),
                "area_fraction": float((row[2] * row[3]) / (width * height)),
                "confidence": float(row[14]),
            }
            for row in valid_faces
        ]
        diagnostics = {
            "image_width": int(width),
            "image_height": int(height),
            "inference_ms": float(latency),
            "raw_detection_count": raw_count,
            "valid_detection_count": 0 if valid_faces is None else int(len(valid_faces)),
            "confidence_scores": confidence_scores,
            "max_confidence": max(confidence_scores, default=None),
            "face_boxes": face_boxes,
        }
        return valid_faces, latency, diagnostics

    @staticmethod
    def _iou(left, right):
        ax1, ay1, aw, ah = left[:4]
        bx1, by1, bw, bh = right[:4]
        ax2, ay2, bx2, by2 = ax1 + aw, ay1 + ah, bx1 + bw, by1 + bh
        inter = max(0.0, min(ax2, bx2) - max(ax1, bx1)) * max(0.0, min(ay2, by2) - max(ay1, by1))
        union = aw * ah + bw * bh - inter
        return inter / union if union else 0.0

    def detect_multi_scale(self, image: np.ndarray, config: DetectionConfig = DetectionConfig()):
        """Detect faces across bounded scales/tiles and map rows to image coordinates."""
        try:
            image = validate_bgr(image)
        except ImageError:
            raise YuNetError("invalid image") from None
        height, width = image.shape[:2]
        started = time.perf_counter()
        jobs = [(image, 1.0, 0, 0)]
        if config.strategy in {"pyramid", "combined"}:
            jobs = []
            for scale in config.pyramid_scales:
                bounded_scale = min(scale, (4_000_000 / (width * height)) ** 0.5, 4096 / max(width, height))
                scaled = cv2.resize(image, (max(1, round(width * bounded_scale)), max(1, round(height * bounded_scale))), interpolation=cv2.INTER_LINEAR)
                jobs.append((scaled, bounded_scale, 0, 0))
        if config.strategy in {"tiled", "combined"}:
            jobs = [] if config.strategy == "tiled" else jobs
            step = max(1, round(config.tile_size * (1 - config.tile_overlap)))
            for top in range(0, height, step):
                for left in range(0, width, step):
                    bottom, right = min(height, top + config.tile_size), min(width, left + config.tile_size)
                    jobs.append((image[top:bottom, left:right], 1.0, left, top))
                    if bottom == height: break
                if bottom == height: break
        raw = []
        for sample, scale, offset_x, offset_y in jobs:
            rows, _, _ = self.detect_faces_with_diagnostics(sample)
            if rows is None: continue
            mapped = rows.copy()
            mapped[:, 0] = mapped[:, 0] / scale + offset_x
            mapped[:, 1] = mapped[:, 1] / scale + offset_y
            mapped[:, 2:4] = mapped[:, 2:4] / scale
            mapped[:, 4:14:2] = mapped[:, 4:14:2] / scale + offset_x
            mapped[:, 5:14:2] = mapped[:, 5:14:2] / scale + offset_y
            raw.extend(mapped)
        valid = validate_face_rows(np.asarray(raw, dtype=np.float32) if raw else None)
        ordered = []
        for row in sorted(valid if valid is not None else [], key=lambda item: (-float(item[14]), float(item[1]), float(item[0]))):
            if not any(self._iou(row, kept) > config.nms_iou for kept in ordered): ordered.append(row)
        final = np.asarray(ordered, dtype=np.float32) if ordered else None
        diagnostics = {
            "image_width": width, "image_height": height, "strategy": config.strategy,
            "scales_processed": len(config.pyramid_scales) if config.strategy in {"pyramid", "combined"} else 1,
            "tiles_processed": len(jobs) if config.strategy in {"tiled", "combined"} else 0,
            "raw_detection_count": len(raw), "valid_detection_count": 0 if valid is None else len(valid),
            "final_detection_count": 0 if final is None else len(final),
            "duplicates_removed": len(raw) - (0 if final is None else len(final)),
            "inference_ms": (time.perf_counter() - started) * 1000,
        }
        return final, diagnostics

