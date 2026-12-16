"""Runtime-neutral face algorithms used by evaluation and future runtimes.

This module deliberately contains no authorization, database, or environment
checks. Callers own those policies and must pass already-authorized image data.
"""

from __future__ import annotations

import math
import time

import numpy as np

from .images import ImageError, preprocess_image
from .sface import SFaceError
from .yunet import YuNetError

EMBEDDING_DIMENSION = 128


def decode_and_preprocess(data):
    """Decode bounded image bytes into the validated BGR array used by YuNet."""
    return preprocess_image(data)


def detect_faces(detector, image):
    """Run the supplied detector and return validated rows plus elapsed ms."""
    try:
        return detector.detect_faces(image)
    except (ImageError, YuNetError):
        raise


def generate_embedding(recognizer, image, detection):
    """Align and embed one validated detector row using the supplied recognizer."""
    started = time.perf_counter()
    try:
        embedding = recognizer.extract_embedding(image, detection).copy()
    except SFaceError:
        return None, (time.perf_counter() - started) * 1000
    try:
        embedding = validate_embedding(embedding)
    except SFaceError:
        return None, (time.perf_counter() - started) * 1000
    elapsed_ms = (time.perf_counter() - started) * 1000
    embedding.setflags(write=False)
    return embedding, elapsed_ms


def validate_embedding(value):
    """Validate the immutable 128-D numeric embedding contract."""
    try:
        vector = np.asarray(value)
        if vector.ndim == 2 and vector.shape[0] == 1:
            vector = vector[0]
        if vector.shape != (EMBEDDING_DIMENSION,) or vector.dtype.kind not in "fiu":
            raise ValueError("embedding dimension or type mismatch")
        vector = np.asarray(vector, dtype=np.float32)
    except (TypeError, ValueError, OverflowError):
        raise SFaceError("invalid embedding output") from None
    if not np.isfinite(vector).all():
        raise SFaceError("embedding output contains non-finite values")
    if not np.linalg.norm(vector):
        raise SFaceError("embedding output has zero norm")
    return vector


def cosine_similarity(left, right):
    """Return finite cosine similarity for two non-zero numeric vectors."""
    first = np.asarray(left)
    second = np.asarray(right)
    if first.ndim != 1 or second.ndim != 1 or first.shape != second.shape:
        raise ValueError("embedding shape mismatch")
    if first.dtype.kind not in "fiu" or second.dtype.kind not in "fiu":
        raise ValueError("numeric embeddings required")
    first = first.astype(np.float64, copy=False)
    second = second.astype(np.float64, copy=False)
    if not np.isfinite(first).all() or not np.isfinite(second).all():
        raise ValueError("finite embeddings required")
    denominator = float(np.linalg.norm(first) * np.linalg.norm(second))
    if not math.isfinite(denominator) or denominator == 0:
        raise ValueError("non-zero embeddings required")
    return float(np.dot(first, second) / denominator)
