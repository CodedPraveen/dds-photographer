"""Internal face search for authorized synthetic evaluation fixtures."""

from .engine import EvaluationImage, FaceProcessingEngine, ProcessingCode
from .gallery import (
    EVALUATION_REFERENCE_THRESHOLD,
    GalleryPhoto,
    MatchResult,
    match_records,
    records_for_scan,
    validate_threshold,
)
from .gallery_postgres import PostgresGalleryFaceRepository


class EvaluationGallerySearch:
    def __init__(self, engine: FaceProcessingEngine):
        self._engine = engine
        self._repository = PostgresGalleryFaceRepository()

    def index_batch(
        self, gallery_id: str, photos: list[GalleryPhoto] | tuple[GalleryPhoto, ...],
    ) -> tuple[ProcessingCode, ...]:
        batch = tuple(photos)
        media_ids = tuple(photo.media_id for photo in batch)
        self._repository.validate_scope(gallery_id, *media_ids)
        if len(set(media_ids)) != len(media_ids):
            raise ValueError("duplicate_media_id")

        scans = self._engine.scan_batch(tuple(photo.image for photo in batch))
        model = self._engine.recognition_model
        for media_id, scan in zip(media_ids, scans, strict=True):
            records = records_for_scan(gallery_id, media_id, model, scan)
            self._repository.apply_scan(gallery_id, media_id, scan.code, records)
        return tuple(scan.code for scan in scans)

    def match(
        self, gallery_id: str, selfie: EvaluationImage,
        threshold: float = EVALUATION_REFERENCE_THRESHOLD,
    ) -> MatchResult:
        """Use an experimental threshold and return only media IDs and scores."""
        self._repository.validate_scope(gallery_id)
        validate_threshold(threshold)
        query = self._engine.process(selfie)
        if query.embedding is None:
            return MatchResult(query.code)
        candidates = self._repository.load_gallery(gallery_id, model=self._engine.recognition_model)
        return match_records(query, candidates, threshold)
