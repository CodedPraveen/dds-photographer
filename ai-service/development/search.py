from __future__ import annotations

import logging
import math

import cv2

from evaluation.face_algorithms import decode_and_preprocess, detect_faces, generate_embedding
from evaluation.images import ImageError, validate_bgr
from evaluation.yunet import YuNetError
from evaluation.yunet import DetectionConfig

from .postgres import transaction


logger = logging.getLogger(__name__)
MAX_FALLBACK_EDGE = 640


def _resize_for_fallback(image):
    height, width = image.shape[:2]
    scale = min(1.0, MAX_FALLBACK_EDGE / max(height, width))
    target_width = max(1, round(width * scale))
    target_height = max(1, round(height * scale))
    resized = image if (target_width, target_height) == (width, height) else cv2.resize(
        image, (target_width, target_height), interpolation=cv2.INTER_AREA
    )
    return validate_bgr(resized)


def _detect_with_diagnostics(detector, image):
    if hasattr(detector, "detect_faces_with_diagnostics"):
        rows, _, diagnostics = detector.detect_faces_with_diagnostics(image)
        return rows, diagnostics
    rows, elapsed_ms = detect_faces(detector, image)
    return rows, {
        "image_width": int(image.shape[1]),
        "image_height": int(image.shape[0]),
        "inference_ms": float(elapsed_ms),
        "raw_detection_count": 0 if rows is None else int(len(rows)),
        "valid_detection_count": 0 if rows is None else int(len(rows)),
        "confidence_scores": [] if rows is None else [float(row[14]) for row in rows],
        "max_confidence": None if rows is None or len(rows) == 0 else float(max(row[14] for row in rows)),
        "face_boxes": [],
    }


class DevelopmentSearch:
    def __init__(self, worker):
        self.worker = worker

    def search(self, gallery_id, participant_id, consent_id, image, *, model, threshold=0.363):
        if not 0 <= threshold <= 1:
            raise ValueError("invalid threshold")
        with transaction() as db:
            consent = db.execute("SELECT 1 FROM dev_face.consent WHERE consent_id=%s AND participant_id=%s AND gallery_id=%s AND active AND withdrawn_at IS NULL", (consent_id, participant_id, gallery_id)).fetchone()
            if consent is None:
                raise ValueError("active development face-search consent required")
        try:
            prepared = decode_and_preprocess(image)
        except ImageError as error:
            logger.warning("development selfie image validation failed: %s", type(error).__name__)
            raise ValueError("invalid_selfie") from error
        with self.worker.inference_lock:
            try:
                detector = self.worker.detector
                if hasattr(detector, "detect_multi_scale"):
                    rows, diagnostics = detector.detect_multi_scale(prepared, getattr(self.worker, "detection_config", DetectionConfig()))
                else:
                    rows, diagnostics = _detect_with_diagnostics(detector, prepared)
                logger.info("development selfie detection diagnostics: %s", diagnostics)
                if rows is None or len(rows) == 0:
                    logger.warning("development selfie detection completed with zero detections")
                    fallback = _resize_for_fallback(prepared)
                    rows, diagnostics = _detect_with_diagnostics(detector, fallback)
                    logger.info("development selfie fallback detection diagnostics: %s", diagnostics)
                    prepared = fallback
            except YuNetError as error:
                logger.warning(
                    "development selfie detector exception: image_width=%d image_height=%d error_type=%s",
                    prepared.shape[1], prepared.shape[0], type(error).__name__,
                )
                raise
            if rows is None or len(rows) == 0:
                logger.warning("development selfie detection completed with zero detections")
                raise ValueError("no_face")
            if len(rows) > 1:
                raise ValueError("single_face_required")
            query_faces = []
            for row in rows:
                embedding, _ = generate_embedding(self.worker.recognizer, prepared, row)
                if embedding is not None:
                    query_faces.append(embedding)
        if not query_faces:
            raise ValueError("embedding_failed")
        with transaction() as db:
            matches = {}
            for embedding in query_faces:
                vector = "[" + ",".join(str(float(value)) for value in embedding) + "]"
                rows = db.execute("""
                    SELECT f.media_id, f.media_revision, 1 - (f.embedding <=> %s::vector) AS score
                    FROM dev_face.faces f
                    JOIN dev_face.media m USING (gallery_id, media_id)
                    WHERE f.gallery_id=%s AND f.model_id=%s AND f.model_version=%s
                      AND m.media_revision=f.media_revision AND m.authorized AND m.deleted_at IS NULL
                      AND m.processing_status IN ('succeeded','partial')
                      AND 1 - (f.embedding <=> %s::vector) >= %s
                    ORDER BY score DESC, f.media_id
                """, (vector, gallery_id, model[0], model[1], vector, threshold)).fetchall()
                for media_id, revision, score in rows:
                    key = (media_id, revision)
                    matches[key] = max(matches.get(key, -math.inf), float(score))
        return {"gallery_id": gallery_id, "model": {"id": model[0], "version": model[1]}, "matches": [{"media_id": media_id, "media_revision": revision, "score": score} for (media_id, revision), score in sorted(matches.items(), key=lambda item: (-item[1], item[0][0]))]}
