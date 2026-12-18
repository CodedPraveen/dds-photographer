from __future__ import annotations

import hashlib
import json
from uuid import uuid4

from .postgres import transaction


class DevelopmentStore:
    def existing_job(self, gallery_id, media_id, revision):
        with transaction() as db:
            row = db.execute("SELECT job_id,status FROM dev_face.index_jobs WHERE gallery_id=%s AND media_id=%s AND media_revision=%s ORDER BY created_at DESC LIMIT 1", (gallery_id, media_id, revision)).fetchone()
        return None if row is None else {"job_id": str(row[0]), "status": row[1]}

    def create_job(self, gallery_id, media_id, revision):
        existing = self.existing_job(gallery_id, media_id, revision)
        if existing is not None:
            return existing["job_id"]
        job_id = uuid4()
        with transaction() as db:
            db.execute("INSERT INTO dev_face.index_jobs (job_id,gallery_id,media_id,media_revision,status) VALUES (%s,%s,%s,%s,'queued')", (job_id, gallery_id, media_id, revision))
        return str(job_id)

    def update_job(self, job_id, status, error_code=None):
        with transaction() as db:
            db.execute("UPDATE dev_face.index_jobs SET status=%s,error_code=%s,completed_at=CASE WHEN %s IN ('succeeded','failed') THEN now() ELSE completed_at END WHERE job_id=%s", (status, error_code, status, job_id))

    def get_job(self, job_id):
        with transaction() as db:
            row = db.execute("SELECT job_id,gallery_id,media_id,media_revision,status,error_code,created_at,completed_at FROM dev_face.index_jobs WHERE job_id=%s", (job_id,)).fetchone()
        if row is None:
            return None
        return {"job_id": str(row[0]), "gallery_id": row[1], "media_id": row[2], "media_revision": row[3], "status": row[4], "error_code": row[5], "created_at": row[6].isoformat(), "completed_at": row[7].isoformat() if row[7] else None}
    def require_active_consent(self, participant_id, gallery_id):
        with transaction() as db:
            row = db.execute("SELECT consent_id FROM dev_face.consent WHERE participant_id=%s AND gallery_id=%s AND active AND withdrawn_at IS NULL", (participant_id, gallery_id)).fetchone()
            if row is None:
                raise ValueError("active development face-search consent required")
            return str(row[0])
    def create_gallery(self, gallery_id, authorization_ref):
        with transaction() as db:
            db.execute("INSERT INTO dev_face.galleries (gallery_id, authorization_ref) VALUES (%s,%s) ON CONFLICT (gallery_id) DO UPDATE SET authorization_ref=EXCLUDED.authorization_ref, active=TRUE", (gallery_id, authorization_ref))

    def create_participant(self, participant_id, authorization_ref, *, adult_fixture=True):
        with transaction() as db:
            db.execute("INSERT INTO dev_face.participants (participant_id, authorization_ref, adult_fixture) VALUES (%s,%s,%s) ON CONFLICT (participant_id) DO UPDATE SET authorization_ref=EXCLUDED.authorization_ref, active=TRUE", (participant_id, authorization_ref, adult_fixture))

    def grant_consent(self, participant_id, gallery_id, notice_version):
        consent_id = uuid4()
        with transaction() as db:
            row = db.execute("SELECT active FROM dev_face.galleries WHERE gallery_id=%s", (gallery_id,)).fetchone()
            participant = db.execute("SELECT active, adult_fixture FROM dev_face.participants WHERE participant_id=%s", (participant_id,)).fetchone()
            if row != (True,) or participant != (True, True):
                raise ValueError("development authorization required")
            db.execute("UPDATE dev_face.consent SET active=FALSE, withdrawn_at=now() WHERE participant_id=%s AND gallery_id=%s AND active", (participant_id, gallery_id))
            db.execute("INSERT INTO dev_face.consent (consent_id, participant_id, gallery_id, purpose, notice_version) VALUES (%s,%s,%s,'development_face_search',%s)", (consent_id, participant_id, gallery_id, notice_version))
        return str(consent_id)

    def withdraw_consent(self, consent_id):
        with transaction() as db:
            db.execute("UPDATE dev_face.consent SET active=FALSE, withdrawn_at=now() WHERE consent_id=%s AND active", (consent_id,))

    def participant(self, participant_id):
        with transaction() as db:
            row = db.execute("SELECT participant_id, authorization_ref, adult_fixture, active FROM dev_face.participants WHERE participant_id=%s", (participant_id,)).fetchone()
        return None if row is None else {"participant_id": row[0], "authorization_ref": row[1], "adult_fixture": row[2], "active": row[3]}

    def replace_media(self, gallery_id, media_id, revision, image, *, authorization_ref, model):
        return self.register_media(gallery_id, media_id, revision, image, authorization_ref=authorization_ref, model=model)

    def invalidate_media(self, gallery_id, media_id):
        self.delete_media(gallery_id, media_id)

    def register_media(self, gallery_id, media_id, revision, image, *, authorization_ref, model):
        checksum = hashlib.sha256(image).hexdigest()
        with transaction() as db:
            authorized = db.execute("SELECT active, authorization_ref FROM dev_face.galleries WHERE gallery_id=%s", (gallery_id,)).fetchone()
            if authorized != (True, authorization_ref):
                raise ValueError("development gallery authorization required")
            current = db.execute("SELECT media_revision, processing_status FROM dev_face.media WHERE gallery_id=%s AND media_id=%s FOR UPDATE", (gallery_id, media_id)).fetchone()
            # Re-registering the same revision is allowed when a prior attempt
            # failed; the normalized payload can be retried idempotently. Only
            # an older revision is stale.
            if current and (revision < current[0] or (revision == current[0] and current[1] != "failed")):
                raise ValueError("stale media revision")
            db.execute("DELETE FROM dev_face.faces WHERE gallery_id=%s AND media_id=%s", (gallery_id, media_id))
            db.execute("INSERT INTO dev_face.media (gallery_id,media_id,media_revision,image,checksum,authorized,model_id,model_version,processing_status) VALUES (%s,%s,%s,%s,%s,TRUE,%s,%s,'queued') ON CONFLICT (gallery_id,media_id) DO UPDATE SET media_revision=EXCLUDED.media_revision,image=EXCLUDED.image,checksum=EXCLUDED.checksum,authorized=TRUE,deleted_at=NULL,model_id=EXCLUDED.model_id,model_version=EXCLUDED.model_version,processing_status='queued'", (gallery_id, media_id, revision, image, checksum, *model))

    def claim_media(self, gallery_id, media_id, revision):
        with transaction() as db:
            row = db.execute("UPDATE dev_face.media SET processing_status='processing' WHERE gallery_id=%s AND media_id=%s AND media_revision=%s AND authorized AND deleted_at IS NULL AND processing_status IN ('queued','failed') RETURNING image, checksum", (gallery_id, media_id, revision)).fetchone()
            if row is None:
                raise ValueError("stale, deleted, unauthorized, or duplicate media revision")
            return bytes(row[0]), row[1]

    def mark_failed(self, gallery_id, media_id, revision, error):
        with transaction() as db:
            db.execute("UPDATE dev_face.media SET processing_status='failed' WHERE gallery_id=%s AND media_id=%s AND media_revision=%s AND deleted_at IS NULL", (gallery_id, media_id, revision))

    def store_faces(self, gallery_id, media_id, revision, faces, model, *, status=None):
        with transaction() as db:
            current = db.execute("SELECT media_revision, deleted_at, authorized FROM dev_face.media WHERE gallery_id=%s AND media_id=%s FOR UPDATE", (gallery_id, media_id)).fetchone()
            if current != (revision, None, True):
                raise ValueError("stale or deleted media revision")
            for face in faces:
                if face.embedding is None:
                    continue
                vector = "[" + ",".join(str(float(value)) for value in face.embedding) + "]"
                db.execute("INSERT INTO dev_face.faces (gallery_id,media_id,media_revision,face_index,face_id,bbox,embedding,model_id,model_version) VALUES (%s,%s,%s,%s,%s,%s,%s::vector,%s,%s)", (gallery_id, media_id, revision, face.face_index, uuid4(), json.dumps(list(face.detection)), vector, *model))
            processing_status = status or ('succeeded' if faces else 'partial')
            db.execute("UPDATE dev_face.media SET processing_status=%s,model_id=%s,model_version=%s WHERE gallery_id=%s AND media_id=%s AND media_revision=%s", (processing_status, *model, gallery_id, media_id, revision))

    def delete_media(self, gallery_id, media_id):
        with transaction() as db:
            db.execute("UPDATE dev_face.media SET authorized=FALSE,deleted_at=now(),processing_status='deleted' WHERE gallery_id=%s AND media_id=%s", (gallery_id, media_id))
            db.execute("DELETE FROM dev_face.faces WHERE gallery_id=%s AND media_id=%s", (gallery_id, media_id))
