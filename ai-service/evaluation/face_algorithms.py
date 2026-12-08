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
    elapsed_ms = (time.perf_counter() - started) * 1000
    embedding.setflags(write=False)
    return embedding, elapsed_ms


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
