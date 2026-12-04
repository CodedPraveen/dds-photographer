from __future__ import annotations

import time
from dataclasses import dataclass, field
from enum import StrEnum
from pathlib import Path
from threading import Lock

import numpy as np

from .artifacts import ArtifactError, load_manifest
from .images import ImageError, preprocess_image
from .isolation import IsolationError, check_environment
from .sface import SFaceAdapter, SFaceError
from .yunet import YuNetAdapter, YuNetError


MAX_BATCH_SIZE = 16


class ProcessingCode(StrEnum):
    OK = "ok"
    UNAUTHORIZED = "unauthorized"
    INVALID_IMAGE = "invalid_image"
    NO_FACE = "no_face"
    MULTIPLE_FACES = "multiple_faces"
    DETECTION_FAILED = "detection_failed"
    EMBEDDING_FAILED = "embedding_failed"


class EngineSetupError(RuntimeError):
    pass


@dataclass(frozen=True)
class EvaluationImage:
    data: np.ndarray | bytes = field(repr=False, compare=False)
    authorized_non_production: bool = False


@dataclass(frozen=True)
class ProcessingResult:
    code: ProcessingCode
    face_count: int | None = None
    detection_ms: float | None = None
    embedding_ms: float | None = None
    embedding: np.ndarray | None = field(default=None, repr=False, compare=False)


class FaceProcessingEngine:
    """Run a one-face embedding pipeline inside the evaluation container."""

    def __init__(self, manifest: Path, model_dir: Path):
        self._require_isolation(model_dir)
        try:
            artifacts = load_manifest(manifest)
            self._detector = YuNetAdapter(artifacts["yunet"], model_dir)
            self._recognizer = SFaceAdapter(artifacts["sface"], model_dir)
        except (ArtifactError, KeyError, OSError, UnicodeError, YuNetError, SFaceError):
            raise EngineSetupError("model_setup_failed") from None
        self._lock = Lock()

    @staticmethod
    def _require_isolation(model_dir: Path | None = None) -> None:
        try:
            check_environment(model_dir=model_dir)
        except IsolationError:
            raise EngineSetupError("isolation_required") from None

    def process(self, item: EvaluationImage) -> ProcessingResult:
        self._require_isolation()
        return self._process(item)

    def process_batch(self, items: list[EvaluationImage] | tuple[EvaluationImage, ...]) -> tuple[ProcessingResult, ...]:
        if type(items) not in (list, tuple) or not 1 <= len(items) <= MAX_BATCH_SIZE:
            raise ValueError("invalid_batch")
        self._require_isolation()
        batch = tuple(items)
        if not 1 <= len(batch) <= MAX_BATCH_SIZE:
            raise ValueError("invalid_batch")
        return tuple(self._process(item) for item in batch)

    def _process(self, item: EvaluationImage) -> ProcessingResult:
        if not isinstance(item, EvaluationImage) or item.authorized_non_production is not True:
            return ProcessingResult(ProcessingCode.UNAUTHORIZED)
        try:
            image = preprocess_image(item.data)
        except ImageError:
            return ProcessingResult(ProcessingCode.INVALID_IMAGE)

        # YuNet changes its input size for each image. Serialize native calls
        # so concurrent users of this engine cannot overwrite that state.
        with self._lock:
            try:
                faces, detection_ms = self._detector.detect_faces(image)
            except YuNetError:
                return ProcessingResult(ProcessingCode.DETECTION_FAILED)
            count = 0 if faces is None else len(faces)
            if count == 0:
                return ProcessingResult(ProcessingCode.NO_FACE, count, detection_ms)
            if count > 1:
                return ProcessingResult(ProcessingCode.MULTIPLE_FACES, count, detection_ms)

            started = time.perf_counter()
            try:
                embedding = self._recognizer.extract_embedding(image, faces[0]).copy()
            except SFaceError:
                elapsed_ms = (time.perf_counter() - started) * 1000
                return ProcessingResult(ProcessingCode.EMBEDDING_FAILED, count, detection_ms, elapsed_ms)
            elapsed_ms = (time.perf_counter() - started) * 1000
        embedding.setflags(write=False)
        return ProcessingResult(ProcessingCode.OK, count, detection_ms, elapsed_ms, embedding)
