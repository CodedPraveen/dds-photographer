from __future__ import annotations

from dataclasses import dataclass, field
from enum import StrEnum
from pathlib import Path
from threading import Lock

import numpy as np

from .artifacts import ArtifactError, load_manifest
from .face_algorithms import decode_and_preprocess, detect_faces, generate_embedding
from .images import ImageError
from .isolation import IsolationError, check_environment
from .sface import SFaceAdapter, SFaceError
from .yunet import YuNetAdapter, YuNetError

# Compatibility seam for the existing evaluation tests and callers. The
# implementation lives in face_algorithms; this name remains patchable.
preprocess_image = decode_and_preprocess


MAX_BATCH_SIZE = 16


class ProcessingCode(StrEnum):
    OK = "ok"
    UNAUTHORIZED = "unauthorized"
    INVALID_IMAGE = "invalid_image"
    NO_FACE = "no_face"
    MULTIPLE_FACES = "multiple_faces"
    DETECTION_FAILED = "detection_failed"
    EMBEDDING_FAILED = "embedding_failed"
    PROCESSING_FAILED = "processing_failed"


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


@dataclass(frozen=True)
class ScannedFace:
    face_index: int
    code: ProcessingCode
    detection: tuple[float, ...] = field(repr=False)
    embedding_ms: float
    embedding: np.ndarray | None = field(repr=False, compare=False)


@dataclass(frozen=True)
class ScanResult:
    code: ProcessingCode
    face_count: int | None = None
    detection_ms: float | None = None
    faces: tuple[ScannedFace, ...] = field(default=(), repr=False)


class FaceProcessingEngine:
    """Run isolated single-face processing and multi-face scanning."""

    def __init__(self, manifest: Path, model_dir: Path):
        self._require_isolation(model_dir)
        try:
            artifacts = load_manifest(manifest)
            self._detector = YuNetAdapter(artifacts["yunet"], model_dir)
            self._recognition_artifact = artifacts["sface"]
            self._recognizer = SFaceAdapter(self._recognition_artifact, model_dir)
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
        results = []
        for item in self._checked_batch(items):
            try:
                results.append(self._process(item))
            except Exception:
                results.append(ProcessingResult(ProcessingCode.PROCESSING_FAILED))
        return tuple(results)

    @property
    def recognition_model(self) -> tuple[str, str]:
        return self._recognition_artifact.id, self._recognition_artifact.version

    def scan(self, item: EvaluationImage) -> ScanResult:
        self._require_isolation()
        return self._scan(item)

    def scan_batch(self, items: list[EvaluationImage] | tuple[EvaluationImage, ...]) -> tuple[ScanResult, ...]:
        results = []
        for item in self._checked_batch(items):
            try:
                results.append(self._scan(item))
            except Exception:
                results.append(ScanResult(ProcessingCode.PROCESSING_FAILED))
        return tuple(results)

    def _checked_batch(self, items) -> tuple[EvaluationImage, ...]:
        if type(items) not in (list, tuple) or not 1 <= len(items) <= MAX_BATCH_SIZE:
            raise ValueError("invalid_batch")
        self._require_isolation()
        batch = tuple(items)
        if not 1 <= len(batch) <= MAX_BATCH_SIZE:
            raise ValueError("invalid_batch")
        return batch

    @staticmethod
    def _prepare(item: EvaluationImage) -> np.ndarray | ProcessingCode:
        if not isinstance(item, EvaluationImage) or item.authorized_non_production is not True:
            return ProcessingCode.UNAUTHORIZED
        try:
            return preprocess_image(item.data)
        except ImageError:
            return ProcessingCode.INVALID_IMAGE

    def _embed(self, image: np.ndarray, detection: np.ndarray):
        return generate_embedding(self._recognizer, image, detection)

    def _scan(self, item: EvaluationImage) -> ScanResult:
        image = self._prepare(item)
        if isinstance(image, ProcessingCode):
            return ScanResult(image)
        with self._lock:
            try:
                rows, detection_ms = detect_faces(self._detector, image)
            except Exception:
                return ScanResult(ProcessingCode.DETECTION_FAILED)
            if rows is None or len(rows) == 0:
                return ScanResult(ProcessingCode.NO_FACE, 0, detection_ms)
            faces = []
            for face_index, row in enumerate(rows):
                try:
                    embedding, elapsed_ms = self._embed(image, row)
                except Exception:
                    embedding, elapsed_ms = None, 0.0
                code = ProcessingCode.OK if embedding is not None else ProcessingCode.EMBEDDING_FAILED
                faces.append(ScannedFace(face_index, code, tuple(map(float, row)), elapsed_ms, embedding))
        code = ProcessingCode.OK if any(face.code == ProcessingCode.OK for face in faces) else ProcessingCode.EMBEDDING_FAILED
        return ScanResult(code, len(faces), detection_ms, tuple(faces))

    def _process(self, item: EvaluationImage) -> ProcessingResult:
        image = self._prepare(item)
        if isinstance(image, ProcessingCode):
            return ProcessingResult(image)

        # YuNet changes its input size for each image. Serialize native calls
        # so concurrent users of this engine cannot overwrite that state.
        with self._lock:
            try:
                faces, detection_ms = detect_faces(self._detector, image)
            except Exception:
                return ProcessingResult(ProcessingCode.DETECTION_FAILED)
            count = 0 if faces is None else len(faces)
            if count == 0:
                return ProcessingResult(ProcessingCode.NO_FACE, count, detection_ms)
            if count > 1:
                return ProcessingResult(ProcessingCode.MULTIPLE_FACES, count, detection_ms)

            try:
                embedding, elapsed_ms = self._embed(image, faces[0])
            except Exception:
                embedding, elapsed_ms = None, 0.0
        code = ProcessingCode.OK if embedding is not None else ProcessingCode.EMBEDDING_FAILED
        return ProcessingResult(code, count, detection_ms, elapsed_ms, embedding)
