"""Private, exact gallery-wide retrieval over completed synthetic index jobs."""

from dataclasses import dataclass
import hashlib
import math
import time

import numpy as np
import psycopg

from .engine import EvaluationImage, ProcessingCode
from .gallery import validate_threshold
from .gallery_postgres import PostgresGalleryFaceRepository
from .indexing import database, model_scope
from .sface import EMBEDDING_DIMENSION


class SearchError(ValueError):
    pass


@dataclass(frozen=True)
class SearchConfig:
    model: tuple[str, str]
    threshold: float
    limit: int = 20
    offset: int = 0
    min_face_edge: float = 1.0
    metric: str = "cosine"

    def __post_init__(self):
        model_scope(self.model)
        if type(self.threshold) not in (int, float):
            raise SearchError("numeric similarity threshold required")
        validate_threshold(self.threshold)
        if (self.metric != "cosine" or type(self.limit) is not int or not 1 <= self.limit <= 100
                or type(self.offset) is not int or not 0 <= self.offset <= 10000
                or type(self.min_face_edge) not in (int, float)
                or not math.isfinite(self.min_face_edge) or not 1 <= self.min_face_edge <= 4096):
            raise SearchError("invalid evaluation search configuration")


class Phase3GallerySearch:
    """Select one detected query face explicitly, then search one registered gallery."""

    def __init__(self, engine):
        self.engine = engine
        self.faces = PostgresGalleryFaceRepository()

    def search(self, gallery: str, query: EvaluationImage, config: SearchConfig, *, face_index=None):
        self.faces.validate_scope(gallery)
        if not isinstance(config, SearchConfig) or config.model != self.engine.recognition_model:
            raise SearchError("query model/version mismatch")
        if not isinstance(query, EvaluationImage) or query.authorized_non_production is not True:
            raise SearchError("explicit non-production authorization is required")
        if not isinstance(query.data, bytes):
            raise SearchError("bounded PNG query bytes are required")
        if face_index is not None and (type(face_index) is not int or face_index < 0):
            raise SearchError("invalid selected face index")
        started = time.perf_counter()
        scan = self.engine.scan(query)
        if scan.code in (ProcessingCode.INVALID_IMAGE, ProcessingCode.UNAUTHORIZED,
                         ProcessingCode.DETECTION_FAILED, ProcessingCode.NO_FACE):
            raise SearchError(str(scan.code))
        if len(scan.faces) > 1 and face_index is None:
            raise SearchError("multiple_query_faces_require_selection")
        selected = 0 if face_index is None else face_index
        if selected >= len(scan.faces):
            raise SearchError("selected_face_not_found")
        face = scan.faces[selected]
        if face.embedding is None:
            raise SearchError("query_embedding_failed")
        box = face.detection[:4]
        if min(box[2:4]) < config.min_face_edge:
            raise SearchError("query_face_below_minimum_edge")
        vector = np.asarray(face.embedding)
        if (vector.shape != (EMBEDDING_DIMENSION,) or vector.dtype.kind not in "fiu"
                or not np.isfinite(vector).all() or not np.any(vector)):
            raise SearchError("invalid_query_embedding")
        try:
            total, rows = self._rank(gallery, config, vector.tolist())
        except psycopg.Error:
            raise SearchError("database_unavailable") from None
        return {
            "gallery_id": gallery,
            "model": {"id": config.model[0], "version": config.model[1]},
            "metric": "cosine", "threshold": config.threshold,
            "score_meaning": "cosine similarity, not an identity probability",
            "aggregation": "best face score per photograph",
            "selected_query_face": selected, "detected_query_faces": len(scan.faces),
            "query_sha256": hashlib.sha256(query.data).hexdigest(),
            "total_photographs": total, "limit": config.limit, "offset": config.offset,
            "results": [{"media_id": media, "best_score": float(score),
                         "matching_face_count": count,
                         "faces": [{"face_index": index, "face_id": str(face_id),
                                    "score": float(face_score), "bbox": box}
                                   for index, face_id, face_score, box in matches]}
                        for media, score, count, matches in rows],
            "search_latency_ms": (time.perf_counter() - started) * 1000,
        }

    def _rank(self, gallery, config, vector):
        # A materialized scoped relation prevents raw cross-gallery rows from
        # entering scoring or pagination. Exact scoring avoids HNSW underfill.
        scope_sql = """
            WITH eligible AS MATERIALIZED (
                SELECT f.media_id, f.face_index, d.face_id, d.bbox, f.embedding
                FROM ai_private.evaluation_index_galleries g
                JOIN ai_private.evaluation_index_media m USING (gallery_id)
                JOIN ai_private.evaluation_index_jobs j ON j.id=m.desired_job
                JOIN ai_private.evaluation_face_records f
                  ON f.gallery_id=m.gallery_id AND f.media_id=m.media_id
                JOIN ai_private.evaluation_index_face_details d
                  ON d.gallery_id=f.gallery_id AND d.media_id=f.media_id
                     AND d.face_index=f.face_index AND d.job_id=j.id
                WHERE g.gallery_id=%s AND g.active AND m.ready AND m.authorized
                  AND m.image IS NOT NULL AND m.revision=j.revision
                  AND j.status IN ('succeeded','partial')
                  AND j.model_id=%s AND j.model_version=%s
                  AND f.model_id=j.model_id AND f.model_version=j.model_version
                  AND f.processing_status='ok' AND f.embedding IS NOT NULL
            ), scored AS (
                SELECT media_id,face_index,face_id,bbox,
                       1 - (embedding OPERATOR(ai_private.<=>) %s::real[]::ai_private.vector(128)) AS score
                FROM eligible
            ), matching AS (
                SELECT * FROM scored WHERE score >= %s
            ), grouped AS (
                SELECT media_id,max(score) AS best_score,count(*)::integer AS face_count,
                       jsonb_agg(jsonb_build_array(face_index,face_id,score,bbox)
                                 ORDER BY score DESC,face_index) AS faces
                FROM matching GROUP BY media_id
            )
        """
        params = (gallery, *config.model, vector, config.threshold, config.limit, config.offset)
        with database() as connection:
            # Repeatable read keeps the count and page consistent for an empty
            # out-of-range page while replacements/deletions happen concurrently.
            connection.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
            rows = connection.execute(scope_sql + '''
                SELECT media_id,best_score,face_count,faces,count(*) OVER () AS total
                FROM grouped ORDER BY best_score DESC,media_id COLLATE "C"
                LIMIT %s OFFSET %s
            ''', params).fetchall()
            if rows:
                return rows[0][4], [row[:4] for row in rows]
            total = connection.execute(scope_sql + " SELECT count(*) FROM grouped", params[:-2]).fetchone()[0]
            return total, []
