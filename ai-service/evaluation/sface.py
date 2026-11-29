from __future__ import annotations

import json
import math
import re
import time
from pathlib import Path
from typing import Callable

import numpy as np

from .artifacts import Artifact, ArtifactError, require_evaluation_approval, verify_artifact
from .dataset import DatasetError, load_dataset
from .images import ImageError, validate_bgr
from .metrics import classification_metrics
from .yunet import YuNetError, validate_face_rows


class SFaceBlocked(ArtifactError):
    pass


class SFaceError(ValueError):
    pass


_PSEUDONYMOUS_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")
EMBEDDING_DIMENSION = 128


def require_sface_approval(artifact: Artifact) -> None:
    try:
        require_evaluation_approval(artifact)
    except ArtifactError:
        raise SFaceBlocked(f"SFace is blocked: {artifact.approval}")


def _single_face(output) -> np.ndarray:
    try:
        rows = validate_face_rows(output)
    except YuNetError:
        raise SFaceError("invalid face detection") from None
    if rows is None or len(rows) != 1:
        raise SFaceError("SFace evaluation requires exactly one face detection")
    return rows


def _alignment_face(detection) -> np.ndarray:
    try:
        row = np.asarray(detection)
    except (TypeError, ValueError, OverflowError):
        raise SFaceError("invalid face detection") from None
    face = _single_face(row[np.newaxis, :] if row.ndim == 1 else row)
    landmarks = face[0, 4:14].reshape(5, 2).astype(np.float64)
    if len(np.unique(landmarks, axis=0)) != 5 or np.linalg.matrix_rank(landmarks - landmarks[0]) != 2:
        raise SFaceError("invalid face landmarks for alignment")
    return face


def _finite_vector(value, dtype) -> np.ndarray:
    try:
        vector = np.asarray(value)
        if vector.ndim == 2 and vector.shape[0] == 1:
            vector = vector[0]
        if vector.ndim != 1 or not vector.size or vector.dtype.kind not in "fiu":
            raise ValueError
        with np.errstate(over="ignore", invalid="ignore"):
            vector = vector.astype(dtype, copy=False)
    except (TypeError, ValueError, OverflowError):
        raise SFaceError("invalid embedding") from None
    if not np.isfinite(vector).all() or not np.any(vector):
        raise SFaceError("embedding must be finite and have non-zero norm")
    return vector


class SFaceAdapter:
    def __init__(self, artifact: Artifact, model_dir: Path, cv2_module=None):
        require_sface_approval(artifact)
        self.path = verify_artifact(artifact, model_dir)
        try:
            started = time.perf_counter()
            self.cv2 = cv2_module or __import__("cv2")
            self.recognizer = self.cv2.FaceRecognizerSF.create(
                str(self.path), "", self.cv2.dnn.DNN_BACKEND_OPENCV, self.cv2.dnn.DNN_TARGET_CPU
            )
            self.model_load_ms = (time.perf_counter() - started) * 1000
        except (AttributeError, ImportError, RuntimeError, TypeError, ValueError):
            raise SFaceError("unable to initialize OpenCV FaceRecognizerSF") from None
        except Exception:
            raise SFaceError("unable to initialize OpenCV FaceRecognizerSF") from None

    def extract_embedding(self, image: np.ndarray, detection) -> np.ndarray:
        try:
            image = validate_bgr(image)
        except ImageError:
            raise SFaceError("invalid image") from None
        face = _alignment_face(detection)
        try:
            aligned = validate_bgr(self.recognizer.alignCrop(image, face))
        except Exception:
            raise SFaceError("SFace alignment failed") from None
        try:
            embedding = self.recognizer.feature(aligned)
        except Exception:
            raise SFaceError("SFace inference failed") from None
        vector = _finite_vector(embedding, np.float32)
        if vector.shape != (EMBEDDING_DIMENSION,):
            raise SFaceError("SFace embedding must have 128 dimensions")
        return vector

    @staticmethod
    def cosine_similarity(first, second) -> float:
        left = _finite_vector(first, np.float64)
        right = _finite_vector(second, np.float64)
        if left.shape != right.shape:
            raise SFaceError("embeddings must have equal dimensions")
        left = left / np.max(np.abs(left))
        right = right / np.max(np.abs(right))
        score = np.dot(left, right) / (np.linalg.norm(left) * np.linalg.norm(right))
        return float(np.clip(score, -1.0, 1.0))


def load_pairs(manifest_path: Path, dataset_root: Path) -> tuple[list[dict], list[dict]]:
    cases = load_dataset(manifest_path, dataset_root)
    try:
        raw = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise DatasetError("invalid pair manifest JSON") from exc
    pairs = raw.get("pairs")
    if not isinstance(pairs, list) or not pairs:
        raise DatasetError("dataset requires a pairs array")
    by_id = {case["id"]: case for case in cases}
    seen = set()
    validated = []
    for pair in pairs:
        if not isinstance(pair, dict) or not isinstance(pair.get("id"), str) or not pair["id"] or not _PSEUDONYMOUS_ID.fullmatch(pair["id"]) or pair["id"] in seen:
            raise DatasetError("pair IDs must be unique strings")
        if not isinstance(pair.get("left"), str) or not isinstance(pair.get("right"), str):
            raise DatasetError(f"invalid pair references: {pair.get('id')}")
        if pair["left"] not in by_id or pair["right"] not in by_id:
            raise DatasetError(f"pair references unknown case: {pair['id']}")
        if pair["left"] == pair["right"]:
            raise DatasetError(f"self-pair is not allowed: {pair['id']}")
        pair_key = tuple(sorted((pair["left"], pair["right"])))
        if any(existing["_key"] == pair_key for existing in validated):
            raise DatasetError(f"duplicate or reversed pair: {pair['id']}")
        if not by_id[pair["left"]]["eligible"] or not by_id[pair["right"]]["eligible"]:
            raise DatasetError(f"pair references ineligible case: {pair['id']}")
        if not isinstance(pair.get("same"), bool):
            raise DatasetError(f"pair label must be boolean: {pair['id']}")
        for case_id in (pair["left"], pair["right"]):
            if by_id[case_id].get("expected_face_count") != 1:
                raise DatasetError(f"SFace pairs require expected_face_count=1: {pair['id']}")
        seen.add(pair["id"])
        validated.append({"id": pair["id"], "left": pair["left"], "right": pair["right"], "same": pair["same"], "_key": pair_key})
    for pair in validated:
        pair.pop("_key", None)
    return cases, validated


def evaluate_pairs(cases: list[dict], pairs: list[dict], adapter: SFaceAdapter, detector: Callable, threshold: float = 0.363, image_loader: Callable | None = None) -> dict:
    if not math.isfinite(threshold) or threshold < -1 or threshold > 1:
        raise SFaceError("threshold must be finite and within [-1, 1]")
    by_id = {case["id"]: case for case in cases}
    if image_loader is None:
        try:
            import cv2
            image_loader = lambda path: cv2.imread(str(path), cv2.IMREAD_COLOR)
        except ImportError as exc:
            raise SFaceError("OpenCV evaluation dependency is not installed") from exc
    embeddings = {}
    for case_id in {ref for pair in pairs for ref in (pair["left"], pair["right"])}:
        image = image_loader(by_id[case_id]["_path"])
        if image is None:
            raise SFaceError(f"invalid image for case {case_id}")
        try:
            detection = _single_face(detector(image))
        except SFaceError:
            raise
        except Exception:
            raise SFaceError(f"invalid face detector output for case {case_id}") from None
        embeddings[case_id] = adapter.extract_embedding(image, detection[0])
    labels = []
    predictions = []
    for pair in pairs:
        score = adapter.cosine_similarity(embeddings[pair["left"]], embeddings[pair["right"]])
        labels.append(pair["same"])
        predictions.append(score >= threshold)
    return {"pair_count": len(pairs), "threshold": threshold, "reference_threshold": 0.363, **classification_metrics(labels, predictions)}

