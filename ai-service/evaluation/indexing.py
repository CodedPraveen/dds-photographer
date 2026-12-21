"""Synthetic-only durable background indexing in the disposable evaluation database."""

from contextlib import contextmanager
import hashlib
import math
from threading import Event, Thread
import time
from uuid import NAMESPACE_OID, uuid4, uuid5

import psycopg

from .engine import EvaluationImage, ProcessingCode, ScanResult
from .gallery import records_for_scan
from .gallery_postgres import PostgresGalleryFaceRepository
from .images import MAX_IMAGE_BYTES
from .isolation import check_environment
from .postgres import connect


class IndexingError(ValueError):
    pass


@contextmanager
def database():
    check_environment()
    with connect() as connection, connection.transaction():
        yield connection


def model_scope(model):
    if (not isinstance(model, tuple) or len(model) != 2
            or any(not isinstance(part, str) or not part.strip() for part in model)):
        raise IndexingError("model ID and version are required")


class IndexingStore:
    """Own evaluation media eligibility, jobs and lifecycle-fenced face writes."""

    faces = PostgresGalleryFaceRepository()

    @staticmethod
    def event(connection, gallery, action, job=None):
        connection.execute(
            "INSERT INTO ai_private.evaluation_index_events (gallery_id, action, job_id) VALUES (%s,%s,%s)",
            (gallery, action, job),
        )

    def register_gallery(self, gallery):
        self.faces.validate_scope(gallery)
        with database() as connection:
            self.faces._lock_gallery(connection, gallery)
            connection.execute(
                "INSERT INTO ai_private.evaluation_index_galleries (gallery_id) VALUES (%s) ON CONFLICT DO NOTHING",
                (gallery,),
            )

    def register_media(self, gallery, media, image, *, synthetic, ready=True):
        self.faces.validate_scope(gallery, media)
        if (synthetic is not True or not isinstance(image, EvaluationImage)
                or image.authorized_non_production is not True):
            raise IndexingError("explicit synthetic evaluation authorization is required")
        if type(ready) is not bool or not isinstance(image.data, bytes) or not 0 < len(image.data) <= MAX_IMAGE_BYTES:
            raise IndexingError("bounded image bytes and boolean readiness are required")
        checksum = hashlib.sha256(image.data).hexdigest()
        with database() as connection:
            self.faces._lock_gallery(connection, gallery)
            active = connection.execute(
                "SELECT active FROM ai_private.evaluation_index_galleries WHERE gallery_id=%s", (gallery,),
            ).fetchone()
            if active != (True,):
                raise IndexingError("gallery is missing or inactive")
            current = connection.execute(
                "SELECT checksum, ready, authorized FROM ai_private.evaluation_index_media WHERE gallery_id=%s AND media_id=%s",
                (gallery, media),
            ).fetchone()
            if current == (checksum, ready, True):
                return
            connection.execute("""
                INSERT INTO ai_private.evaluation_index_media
                    (gallery_id,media_id,ready,authorized,image,checksum) VALUES (%s,%s,%s,true,%s,%s)
                ON CONFLICT (gallery_id,media_id) DO UPDATE SET
                    revision=evaluation_index_media.revision+1, desired_job=NULL,
                    ready=EXCLUDED.ready, authorized=true, image=EXCLUDED.image,
                    checksum=EXCLUDED.checksum, updated_at=clock_timestamp()
            """, (gallery, media, ready, image.data, checksum))
            self._invalidate(connection, gallery, media)
            self.event(connection, gallery, "media_registered")

    def _invalidate(self, connection, gallery, media=None):
        predicate = "gallery_id=%s" + (" AND media_id=%s" if media is not None else "")
        params = (gallery, media) if media is not None else (gallery,)
        connection.execute(f"DELETE FROM ai_private.evaluation_face_records WHERE {predicate}", params)
        connection.execute(f"""
            UPDATE ai_private.evaluation_index_jobs SET status='cancelled', lease_token=NULL,
                lease_until=NULL, updated_at=clock_timestamp()
            WHERE {predicate} AND status IN ('pending','retry','running')
        """, params)

    def delete_media(self, gallery, media):
        self.faces.validate_scope(gallery, media)
        with database() as connection:
            self.faces._lock_gallery(connection, gallery)
            connection.execute("""
                UPDATE ai_private.evaluation_index_media SET ready=false, authorized=false,
                    image=NULL, revision=revision+1, desired_job=NULL, updated_at=clock_timestamp()
                WHERE gallery_id=%s AND media_id=%s
            """, (gallery, media))
            self._invalidate(connection, gallery, media)
            self.event(connection, gallery, "media_deleted")

    def delete_gallery(self, gallery):
        self.faces.validate_scope(gallery)
        with database() as connection:
            self.faces._lock_gallery(connection, gallery)
            connection.execute("UPDATE ai_private.evaluation_index_galleries SET active=false WHERE gallery_id=%s", (gallery,))
            connection.execute("""
                UPDATE ai_private.evaluation_index_media SET ready=false, authorized=false,
                    image=NULL, revision=revision+1, desired_job=NULL WHERE gallery_id=%s
            """, (gallery,))
            self._invalidate(connection, gallery)
            self.event(connection, gallery, "gallery_deleted")

    def enqueue(self, gallery, media, model, *, request_key="initial", max_attempts=3):
        self.faces.validate_scope(gallery, media)
        model_scope(model)
        if not isinstance(request_key, str) or not request_key.strip() or type(max_attempts) is not int or not 1 <= max_attempts <= 10:
            raise IndexingError("request key and retry budget are required")
        with database() as connection:
            self.faces._lock_gallery(connection, gallery)
            row = connection.execute("""
                SELECT m.revision FROM ai_private.evaluation_index_media m
                JOIN ai_private.evaluation_index_galleries g USING (gallery_id)
                WHERE m.gallery_id=%s AND m.media_id=%s AND g.active AND m.ready
                  AND m.authorized AND m.image IS NOT NULL
            """, (gallery, media)).fetchone()
            if row is None:
                raise IndexingError("eligible synthetic media is unavailable")
            job = uuid4()
            inserted = connection.execute("""
                INSERT INTO ai_private.evaluation_index_jobs
                    (id,gallery_id,media_id,revision,model_id,model_version,request_key,max_attempts)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (gallery_id,media_id,revision,model_id,model_version,request_key) DO NOTHING RETURNING id
            """, (job, gallery, media, row[0], *model, request_key, max_attempts)).fetchone()
            if inserted is None:
                return connection.execute("""
                    SELECT id FROM ai_private.evaluation_index_jobs WHERE gallery_id=%s AND media_id=%s
                    AND revision=%s AND model_id=%s AND model_version=%s AND request_key=%s
                """, (gallery, media, row[0], *model, request_key)).fetchone()[0]
            connection.execute("""
                UPDATE ai_private.evaluation_index_jobs SET status='cancelled', lease_token=NULL, lease_until=NULL
                WHERE gallery_id=%s AND media_id=%s AND id<>%s AND status IN ('pending','retry','running')
            """, (gallery, media, job))
            connection.execute("""
                UPDATE ai_private.evaluation_index_media SET desired_job=%s
                WHERE gallery_id=%s AND media_id=%s
            """, (job, gallery, media))
            self.event(connection, gallery, "enqueued", job)
            return job

    def claim(self, model, *, lease_seconds=60):
        model_scope(model)
        if type(lease_seconds) is not int or not 1 <= lease_seconds <= 3600:
            raise IndexingError("bounded lease is required")
        with database() as connection:
            # Candidate read takes no row lock. Every state transition locks gallery first.
            candidate = connection.execute("""
                SELECT j.id,j.gallery_id FROM ai_private.evaluation_index_jobs j
                WHERE model_id=%s AND model_version=%s AND (
                    (status IN ('pending','retry') AND available_at<=clock_timestamp())
                    OR (status='running' AND lease_until<clock_timestamp()))
                AND EXISTS (SELECT 1 FROM ai_private.evaluation_index_media m
                    JOIN ai_private.evaluation_index_galleries g USING (gallery_id)
                    WHERE m.desired_job=j.id AND m.gallery_id=j.gallery_id AND m.media_id=j.media_id
                      AND m.revision=j.revision AND m.ready AND m.authorized AND m.image IS NOT NULL AND g.active)
                ORDER BY available_at, created_at, id LIMIT 1
            """, model).fetchone()
            if candidate is None:
                return None
            job, gallery = candidate
            self.faces._lock_gallery(connection, gallery)
            row = connection.execute("""
                SELECT j.media_id,j.revision,j.attempts,j.max_attempts,m.image,m.checksum
                FROM ai_private.evaluation_index_jobs j
                JOIN ai_private.evaluation_index_media m USING (gallery_id,media_id)
                JOIN ai_private.evaluation_index_galleries g USING (gallery_id)
                WHERE j.id=%s AND g.active AND m.ready AND m.authorized AND m.desired_job=j.id
                  AND m.revision=j.revision AND m.image IS NOT NULL
                  AND ((j.status IN ('pending','retry') AND j.available_at<=clock_timestamp())
                    OR (j.status='running' AND j.lease_until<clock_timestamp()))
                FOR UPDATE OF j
            """, (job,)).fetchone()
            if row is None:
                return None
            media, revision, attempts, maximum, image, checksum = row
            if attempts >= maximum:
                connection.execute("""
                    UPDATE ai_private.evaluation_index_jobs SET status='failed',
                        result_code='lease_exhausted', lease_token=NULL, lease_until=NULL,
                        updated_at=clock_timestamp() WHERE id=%s
                """, (job,))
                self.event(connection, gallery, "failed", job)
                return None
            token = uuid4()
            connection.execute("""
                UPDATE ai_private.evaluation_index_jobs SET status='running', attempts=attempts+1,
                    lease_token=%s, lease_until=clock_timestamp()+(%s * interval '1 second'), updated_at=clock_timestamp()
                WHERE id=%s
            """, (token, lease_seconds, job))
            self.event(connection, gallery, "claimed", job)
            return {"id": job, "gallery": gallery, "media": media, "revision": revision,
                    "token": token, "image": bytes(image), "checksum": checksum, "model": model}

    def finish(self, job, scan, duration_ms, *, retry_seconds=1):
        if not math.isfinite(duration_ms) or duration_ms < 0 or type(retry_seconds) is not int or not 0 <= retry_seconds <= 3600:
            raise IndexingError("invalid processing duration or retry delay")
        with database() as connection:
            self.faces._lock_gallery(connection, job["gallery"])
            row = connection.execute("""
                SELECT j.attempts,j.max_attempts FROM ai_private.evaluation_index_jobs j
                JOIN ai_private.evaluation_index_media m USING (gallery_id,media_id)
                JOIN ai_private.evaluation_index_galleries g USING (gallery_id)
                WHERE j.id=%s AND j.lease_token=%s AND j.status='running'
                    AND j.lease_until>=clock_timestamp() AND m.desired_job=j.id
                    AND g.active AND m.ready AND m.authorized AND m.revision=j.revision
                    AND j.revision=%s AND j.gallery_id=%s AND j.media_id=%s
                    AND j.model_id=%s AND j.model_version=%s FOR UPDATE OF j
            """, (job["id"], job["token"], job["revision"], job["gallery"], job["media"], *job["model"])).fetchone()
            if row is None:
                return False
            if scan.code in (ProcessingCode.OK, ProcessingCode.NO_FACE, ProcessingCode.EMBEDDING_FAILED):
                records = records_for_scan(job["gallery"], job["media"], job["model"], scan)
                self.faces.apply_scan(job["gallery"], job["media"], scan.code, records, connection=connection)
                for face in scan.faces:
                    connection.execute("""
                        INSERT INTO ai_private.evaluation_index_face_details
                            (gallery_id,media_id,face_index,face_id,job_id,bbox) VALUES (%s,%s,%s,%s,%s,%s)
                    """, (job["gallery"], job["media"], face.face_index,
                          uuid5(NAMESPACE_OID, f'{job["id"]}:{face.face_index}'), job["id"], list(face.detection[:4])))
                has_success = any(face.embedding is not None for face in scan.faces)
                has_failure = any(face.embedding is None for face in scan.faces)
                if has_failure and not has_success:
                    status = "retry" if row[0] < row[1] else "failed"
                else:
                    status = "partial" if has_failure else "succeeded"
            else:
                retryable = scan.code in (
                    ProcessingCode.DETECTION_FAILED,
                    ProcessingCode.PROCESSING_FAILED,
                )
                status = "retry" if retryable and row[0] < row[1] else "failed"
            connection.execute("""
                UPDATE ai_private.evaluation_index_jobs SET status=%s,result_code=%s,duration_ms=coalesce(duration_ms,0)+%s,
                    lease_token=NULL,lease_until=NULL,available_at=clock_timestamp()+(%s * interval '1 second'),
                    updated_at=clock_timestamp() WHERE id=%s
            """, (status, scan.code.value, duration_ms, retry_seconds, job["id"]))
            self.event(connection, job["gallery"], status, job["id"])
            return True

    def renew(self, job, lease_seconds):
        if type(lease_seconds) is not int or not 1 <= lease_seconds <= 3600:
            raise IndexingError("bounded lease is required")
        with database() as connection:
            self.faces._lock_gallery(connection, job["gallery"])
            renewed = connection.execute("""
                UPDATE ai_private.evaluation_index_jobs j
                SET lease_until=clock_timestamp()+(%s * interval '1 second')
                FROM ai_private.evaluation_index_media m, ai_private.evaluation_index_galleries g
                WHERE j.id=%s AND j.lease_token=%s AND j.status='running'
                    AND j.lease_until>=clock_timestamp() AND j.gallery_id=%s
                    AND m.gallery_id=j.gallery_id AND m.media_id=j.media_id
                    AND m.desired_job=j.id AND m.revision=j.revision AND m.ready AND m.authorized
                    AND g.gallery_id=j.gallery_id AND g.active
                RETURNING j.id
            """, (lease_seconds, job["id"], job["token"], job["gallery"])).fetchone()
            return renewed is not None

    def media_status(self, gallery, media):
        """Private operational metadata only; no image bytes or embeddings."""
        self.faces.validate_scope(gallery, media)
        with database() as connection:
            current = connection.execute("""
                SELECT m.revision,m.ready,m.authorized,j.status,j.result_code,j.attempts,
                       j.model_id,j.model_version
                FROM ai_private.evaluation_index_media m
                LEFT JOIN ai_private.evaluation_index_jobs j ON j.id=m.desired_job
                WHERE m.gallery_id=%s AND m.media_id=%s
            """, (gallery, media)).fetchone()
            if current is None:
                return None
            faces = connection.execute("""
                SELECT f.face_index,f.processing_status,f.model_id,f.model_version,d.face_id,d.bbox
                FROM ai_private.evaluation_face_records f
                JOIN ai_private.evaluation_index_face_details d USING (gallery_id,media_id,face_index)
                WHERE f.gallery_id=%s AND f.media_id=%s ORDER BY f.face_index
            """, (gallery, media)).fetchall()
            return {
                "revision": current[0], "ready": current[1], "authorized": current[2],
                "job_status": current[3], "result_code": current[4], "attempts": current[5],
                "requested_model": {"id": current[6], "version": current[7]},
                "faces": [{"index": row[0], "status": row[1], "model_id": row[2],
                           "model_version": row[3], "face_id": str(row[4]), "bbox": row[5]} for row in faces],
            }

    def report(self, gallery):
        self.faces.validate_scope(gallery)
        with database() as connection:
            statuses = dict.fromkeys(("pending", "running", "retry", "succeeded", "partial", "failed", "cancelled"), 0)
            statuses.update(connection.execute("""
                SELECT status,count(*) FROM ai_private.evaluation_index_jobs
                WHERE gallery_id=%s GROUP BY status
            """, (gallery,)).fetchall())
            totals = connection.execute("""
                SELECT coalesce(sum(attempts),0),coalesce(sum(greatest(attempts-1,0)),0),
                       coalesce(sum(duration_ms),0)
                FROM ai_private.evaluation_index_jobs WHERE gallery_id=%s
            """, (gallery,)).fetchone()
            models = connection.execute("""
                SELECT model_id,model_version,count(*) FROM ai_private.evaluation_face_records
                WHERE gallery_id=%s GROUP BY model_id,model_version ORDER BY model_id,model_version
            """, (gallery,)).fetchall()
            indexed = connection.execute("""
                SELECT count(DISTINCT media_id) FROM ai_private.evaluation_index_jobs
                WHERE gallery_id=%s AND status IN ('succeeded','partial')
            """, (gallery,)).fetchone()[0]
            current = connection.execute("""
                SELECT count(*) FROM ai_private.evaluation_index_media m
                JOIN ai_private.evaluation_index_galleries g USING (gallery_id)
                JOIN ai_private.evaluation_index_jobs j ON j.id=m.desired_job
                WHERE m.gallery_id=%s AND g.active AND m.ready AND m.authorized
                    AND m.revision=j.revision AND j.status IN ('succeeded','partial')
            """, (gallery,)).fetchone()[0]
            return {"jobs": statuses, "attempts": int(totals[0]), "retries": int(totals[1]),
                    "recorded_duration_ms": float(totals[2]), "historically_indexed_media": indexed,
                    "currently_indexed_media": current,
                    "models": [{"id": model, "version": version, "faces": count} for model, version, count in models]}


class IndexingWorker:
    """One stoppable evaluation thread; durable claims allow restart after crashes."""

    def __init__(self, engine, store=None, *, lease_seconds=60, retry_seconds=1):
        if type(lease_seconds) is not int or not 1 <= lease_seconds <= 3600:
            raise IndexingError("bounded lease is required")
        if type(retry_seconds) is not int or not 0 <= retry_seconds <= 3600:
            raise IndexingError("bounded retry delay is required")
        self.engine = engine
        self.store = store or IndexingStore()
        self.lease_seconds = lease_seconds
        self.retry_seconds = retry_seconds
        self.stop_event = Event()
        self.thread = None
        self.failure = None

    def run_once(self):
        job = self.store.claim(self.engine.recognition_model, lease_seconds=self.lease_seconds)
        if job is None:
            return False
        started = time.monotonic()
        done = Event()
        heartbeat = Thread(target=self._heartbeat, args=(job, done), daemon=True)
        heartbeat.start()
        try:
            if hashlib.sha256(job["image"]).hexdigest() != job["checksum"]:
                scan = ScanResult(ProcessingCode.INVALID_IMAGE)
            else:
                try:
                    scan = self.engine.scan(EvaluationImage(job["image"], True))
                except Exception:
                    # Keep the failure attached to this media job. A broken model
                    # or unexpected OpenCV error must not stop unrelated images.
                    scan = ScanResult(ProcessingCode.PROCESSING_FAILED)
        finally:
            done.set()
            heartbeat.join(6)
        self.store.finish(job, scan, (time.monotonic() - started) * 1000, retry_seconds=self.retry_seconds)
        return True

    def _heartbeat(self, job, done):
        try:
            while not done.wait(self.lease_seconds / 3):
                if self.stop_event.is_set():
                    return
                if not self.store.renew(job, self.lease_seconds):
                    return
        except (psycopg.Error, RuntimeError, ValueError, OSError):
            # A failed renewal cannot authorize a stale completion.
            return

    def _run(self):
        while not self.stop_event.is_set():
            try:
                if not self.run_once():
                    self.stop_event.wait(.1)
                self.failure = None
            except psycopg.Error:
                # A database outage affects only the current job attempt. The
                # lease expires and the same media can be claimed after recovery.
                self.failure = "database_unavailable"
                self.stop_event.wait(.5)
            except (RuntimeError, ValueError, OSError):
                # Keep the worker alive for unrelated media and avoid exposing
                # image bytes, connection strings, or exception messages.
                self.failure = "worker_iteration_failed"
                self.stop_event.wait(.5)

    def start(self):
        if self.thread is not None and self.thread.is_alive():
            raise IndexingError("worker already running")
        self.stop_event.clear()
        self.failure = None
        self.thread = Thread(target=self._run, name="dds-evaluation-indexer", daemon=True)
        self.thread.start()

    def stop(self, timeout=5):
        self.stop_event.set()
        if self.thread is not None:
            self.thread.join(timeout)
        return self.thread is None or not self.thread.is_alive()
