from __future__ import annotations

import math
from collections.abc import Iterable
from dataclasses import dataclass, field
from threading import Lock

import numpy as np

from .engine import EvaluationImage, FaceProcessingEngine, ProcessingCode, ProcessingResult, ScanResult
from .sface import SFaceAdapter


# OpenCV SFace evaluation reference. Gallery accuracy has not been validated.
EVALUATION_REFERENCE_THRESHOLD = 0.363


@dataclass(frozen=True)
class GalleryPhoto:
    media_id: str
    image: EvaluationImage = field(repr=False)


@dataclass(frozen=True)
class GalleryFaceRecord:
    gallery_id: str
    media_id: str
    face_index: int
    model_id: str
    model_version: str
    code: ProcessingCode
    embedding: np.ndarray | None = field(repr=False, compare=False)


@dataclass(frozen=True)
class MediaMatch:
    media_id: str
    score: float


@dataclass(frozen=True)
class MatchResult:
    code: ProcessingCode
    matches: tuple[MediaMatch, ...] = ()


def records_for_scan(
    gallery_id: str, media_id: str, model: tuple[str, str], scan: ScanResult,
) -> tuple[GalleryFaceRecord, ...]:
    model_id, model_version = model
    return tuple(
        GalleryFaceRecord(
            gallery_id, media_id, face.face_index, model_id, model_version, face.code, face.embedding,
        )
        for face in scan.faces
    )


def validate_threshold(threshold: float) -> None:
    if not math.isfinite(threshold) or not -1 <= threshold <= 1:
        raise ValueError("threshold must be finite and within [-1, 1]")


def match_records(
    query: ProcessingResult, candidates: Iterable[GalleryFaceRecord], threshold: float,
) -> MatchResult:
    if query.embedding is None:
        return MatchResult(query.code)
    scores: dict[str, float] = {}
    for face in candidates:
        if face.embedding is None:
            continue
        score = SFaceAdapter.cosine_similarity(query.embedding, face.embedding)
        if score >= threshold and score > scores.get(face.media_id, -math.inf):
            scores[face.media_id] = score
    matches = tuple(
        MediaMatch(media_id, score)
        for media_id, score in sorted(scores.items(), key=lambda item: (-item[1], item[0]))
    )
    return MatchResult(query.code, matches)


class GalleryEmbeddingIndex:
    """In-memory index for authorized non-production evaluation inputs."""

    def __init__(self, engine: FaceProcessingEngine):
        self._engine = engine
        self._galleries: dict[str, dict[str, tuple[GalleryFaceRecord, ...]]] = {}
        self._lock = Lock()

    def index_batch(
        self, gallery_id: str, photos: list[GalleryPhoto] | tuple[GalleryPhoto, ...]
    ) -> tuple[ProcessingCode, ...]:
        """Replace the face records for each successfully scanned media ID."""
        self._validate_id(gallery_id)
        batch = tuple(photos)
        for photo in batch:
            self._validate_id(photo.media_id)
        if len({photo.media_id for photo in batch}) != len(batch):
            raise ValueError("duplicate_media_id")

        model = self._engine.recognition_model
        with self._lock:
            scans = self._engine.scan_batch(tuple(photo.image for photo in batch))
            updates = {}
            for photo, scan in zip(batch, scans, strict=True):
                # A failed detection or invalid input leaves the previous scan intact.
                if scan.face_count is None:
                    continue
                updates[photo.media_id] = records_for_scan(gallery_id, photo.media_id, model, scan)
            if updates:
                self._galleries.setdefault(gallery_id, {}).update(updates)
        return tuple(scan.code for scan in scans)

    def match(
        self, gallery_id: str, selfie: EvaluationImage,
        threshold: float = EVALUATION_REFERENCE_THRESHOLD,
    ) -> MatchResult:
        self._validate_id(gallery_id)
        validate_threshold(threshold)
        query = self._engine.process(selfie)
        if query.embedding is None:
            return MatchResult(query.code)

        model = self._engine.recognition_model
        with self._lock:
            candidates = tuple(self._galleries.get(gallery_id, {}).values())
        compatible = (
            face for records in candidates for face in records
            if (face.model_id, face.model_version) == model
        )
        return match_records(query, compatible, threshold)

    @staticmethod
    def _validate_id(value: str) -> None:
        if not isinstance(value, str) or not value.strip():
            raise ValueError("invalid_gallery_or_media_id")
