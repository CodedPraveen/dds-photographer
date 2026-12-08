"""Persist synthetic GalleryFaceRecord fixtures in disposable PostgreSQL."""

from collections.abc import Sequence
from contextlib import nullcontext

import numpy as np

from .engine import ProcessingCode
from .gallery import GalleryFaceRecord, MediaMatch, validate_threshold
from .postgres import connect
from .sface import EMBEDDING_DIMENSION


class PostgresGalleryFaceRepository:
    @staticmethod
    def validate_scope(*identifiers: str) -> None:
        for identifier in identifiers:
            if not isinstance(identifier, str) or not identifier.startswith("synthetic-") or len(identifier) <= 10:
                raise ValueError("A synthetic gallery or media ID is required")

    @classmethod
    def _rows(cls, gallery_id, media_id, records):
        cls.validate_scope(gallery_id, media_id)
        rows = []
        for record in records:
            if (record.gallery_id, record.media_id) != (gallery_id, media_id):
                raise ValueError("Face record falls outside the requested gallery and media")
            embedding = record.embedding.tolist() if record.embedding is not None else None
            rows.append((gallery_id, media_id, record.face_index, record.model_id,
                         record.model_version, record.code.value, embedding))
        return rows

    @staticmethod
    def _lock_gallery(connection, gallery_id):
        connection.execute(
            "SELECT pg_catalog.pg_advisory_xact_lock(73422, pg_catalog.hashtext(%s))",
            (gallery_id,),
        )

    @staticmethod
    def _delete_media(connection, gallery_id, media_id):
        connection.execute(
            "DELETE FROM ai_private.evaluation_face_records WHERE gallery_id = %s AND media_id = %s",
            (gallery_id, media_id),
        )

    def save_media(self, gallery_id: str, media_id: str, records: Sequence[GalleryFaceRecord]) -> None:
        """Upsert supplied face positions and preserve other positions for this media."""
        rows = self._rows(gallery_id, media_id, records)
        with connect() as connection, connection.cursor() as cursor:
            self._lock_gallery(connection, gallery_id)
            cursor.executemany(
                """
                INSERT INTO ai_private.evaluation_face_records
                    (gallery_id, media_id, face_index, model_id, model_version, processing_status, embedding)
                VALUES (%s, %s, %s, %s, %s, %s, %s::real[]::ai_private.vector(128))
                ON CONFLICT (gallery_id, media_id, face_index) DO UPDATE SET
                    model_id = EXCLUDED.model_id,
                    model_version = EXCLUDED.model_version,
                    processing_status = EXCLUDED.processing_status,
                    embedding = EXCLUDED.embedding,
                    updated_at = CURRENT_TIMESTAMP
                """,
                rows,
            )

    def apply_scan(
        self, gallery_id: str, media_id: str, code: ProcessingCode,
        records: Sequence[GalleryFaceRecord] = (), *, connection=None,
    ) -> None:
        """Apply the evaluation engine's scan outcome in one write transaction."""
        rows = self._rows(gallery_id, media_id, records)
        if code in (ProcessingCode.UNAUTHORIZED, ProcessingCode.INVALID_IMAGE, ProcessingCode.DETECTION_FAILED):
            if rows:
                raise ValueError("A failed scan cannot supply face records")
            return
        if code == ProcessingCode.NO_FACE:
            if rows:
                raise ValueError("A zero-face scan cannot supply face records")
        elif not rows or code not in (ProcessingCode.OK, ProcessingCode.EMBEDDING_FAILED):
            raise ValueError("A completed face scan requires face records")
        has_embedding = any(record.code == ProcessingCode.OK for record in records)
        if code != ProcessingCode.NO_FACE and has_embedding != (code == ProcessingCode.OK):
            raise ValueError("Scan status does not match the face records")
        context = nullcontext(connection) if connection is not None else connect()
        with context as connection, connection.transaction(), connection.cursor() as cursor:
            self._lock_gallery(connection, gallery_id)
            self._delete_media(connection, gallery_id, media_id)
            cursor.executemany(
                """
                INSERT INTO ai_private.evaluation_face_records
                    (gallery_id, media_id, face_index, model_id, model_version, processing_status, embedding)
                VALUES (%s, %s, %s, %s, %s, %s, %s::real[]::ai_private.vector(128))
                """,
                rows,
            )

    def load_gallery(
        self, gallery_id: str, *, model: tuple[str, str] | None = None,
    ) -> tuple[GalleryFaceRecord, ...]:
        self.validate_scope(gallery_id)
        query = """
            SELECT media_id, face_index, model_id, model_version, processing_status, embedding::real[]
            FROM ai_private.evaluation_face_records WHERE gallery_id = %s
        """
        params = (gallery_id,)
        if model is not None:
            query += " AND model_id = %s AND model_version = %s"
            params += model
        with connect() as connection:
            rows = connection.execute(query + " ORDER BY media_id, face_index", params).fetchall()
        records = []
        for media_id, face_index, model_id, model_version, status, values in rows:
            embedding = np.asarray(values, dtype=np.float32) if values is not None else None
            if embedding is not None:
                embedding.setflags(write=False)
            records.append(GalleryFaceRecord(
                gallery_id, media_id, face_index, model_id, model_version, ProcessingCode(status), embedding,
            ))
        return tuple(records)

    def search(
        self, gallery_id: str, model: tuple[str, str], embedding: np.ndarray, threshold: float,
    ) -> tuple[MediaMatch, ...]:
        """Return exact, thresholded media scores for one gallery and model."""
        self.validate_scope(gallery_id)
        validate_threshold(threshold)
        if (
            embedding.shape != (EMBEDDING_DIMENSION,) or embedding.dtype.kind not in "fiu"
            or not np.isfinite(embedding).all() or not np.any(embedding)
        ):
            raise ValueError("Expected one finite, nonzero 128-dimensional embedding")
        with connect() as connection:
            rows = connection.execute(
                """
                WITH best_faces AS (
                    SELECT media_id,
                           min(embedding OPERATOR(ai_private.<=>) %s::real[]::ai_private.vector(128)) AS distance
                    FROM ai_private.evaluation_face_records
                    WHERE gallery_id = %s AND model_id = %s AND model_version = %s
                      AND processing_status = 'ok' AND embedding IS NOT NULL
                    GROUP BY media_id
                )
                SELECT media_id, 1 - distance AS score
                FROM best_faces
                WHERE 1 - distance >= %s
                ORDER BY distance, media_id COLLATE "C"
                """,
                (embedding.tolist(), gallery_id, *model, threshold),
            ).fetchall()
        return tuple(MediaMatch(media_id, score) for media_id, score in rows)

    def delete_media(self, gallery_id: str, media_id: str) -> None:
        self.validate_scope(gallery_id, media_id)
        with connect() as connection:
            self._lock_gallery(connection, gallery_id)
            self._delete_media(connection, gallery_id, media_id)

    def delete_gallery(self, gallery_id: str) -> None:
        self.validate_scope(gallery_id)
        with connect() as connection:
            self._lock_gallery(connection, gallery_id)
            connection.execute(
                "DELETE FROM ai_private.evaluation_face_records WHERE gallery_id = %s",
                (gallery_id,),
            )
