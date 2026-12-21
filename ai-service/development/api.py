from __future__ import annotations

import base64
import hashlib
import hmac
import logging
import os
from uuid import UUID
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from evaluation.yunet import YuNetError

from .postgres import connection
from .search import DevelopmentSearch
from .store import DevelopmentStore
from .worker import DevelopmentFaceWorker


def _configure_development_logging():
    """Expose development diagnostics without changing the service contract."""
    logger = logging.getLogger("development")
    logger.setLevel(logging.INFO)
    if not logger.handlers:
        handler = logging.StreamHandler()
        handler.setLevel(logging.INFO)
        logger.addHandler(handler)


class IndexRequest(BaseModel):
    media_revision: int = Field(gt=0)
    image_base64: str = Field(min_length=1)
    authorization_ref: str = Field(min_length=1, max_length=128)
    participant_id: str = Field(min_length=1, max_length=128)
    model_id: str = "sface"
    model_version: str = "2021dec"


class SearchRequest(BaseModel):
    participant_id: str = Field(min_length=1, max_length=128)
    consent_id: str
    selfie_base64: str = Field(min_length=1)
    model_id: str = "sface"
    model_version: str = "2021dec"
    threshold: float = Field(default=0.363, ge=0, le=1)


class GalleryRequest(BaseModel):
    authorization_ref: str = Field(min_length=1, max_length=128)


class ParticipantRequest(BaseModel):
    authorization_ref: str = Field(min_length=1, max_length=128)
    adult_fixture: bool = True


class ConsentRequest(BaseModel):
    participant_id: str = Field(min_length=1, max_length=128)
    notice_version: str = Field(min_length=1, max_length=128)


class MediaLifecycleRequest(IndexRequest):
    pass


def _auth(secret: str, supplied: str | None):
    if not secret or not supplied or not hmac.compare_digest(secret, supplied):
        raise HTTPException(status_code=401, detail="service authentication required")


def create_app(worker=None):
    @asynccontextmanager
    async def lifespan(app):
        _configure_development_logging()
        app.state.worker = worker or DevelopmentFaceWorker(Path(os.environ["DEV_FACE_MODEL_MANIFEST"]), Path(os.environ["DEV_FACE_MODEL_DIR"]))
        app.state.search = DevelopmentSearch(app.state.worker)
        yield

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    secret = os.getenv("DEV_FACE_SERVICE_SECRET", "")

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.get("/ready")
    def ready():
        try:
            with connection() as db:
                db.execute("SELECT 1 FROM pg_extension WHERE extname='vector'").fetchone()
            if not getattr(app.state, "worker", None):
                raise RuntimeError
            return {"status": "ready", "model": {"id": app.state.worker.model.id, "version": app.state.worker.model.version}}
        except Exception:
            raise HTTPException(status_code=503, detail="development face service unavailable") from None

    @app.post("/development/galleries/{gallery_id}")
    def register_gallery(gallery_id: str, body: GalleryRequest, x_dev_face_secret: str | None = Header(default=None)):
        _auth(secret, x_dev_face_secret)
        if not gallery_id or len(gallery_id) > 128 or "/" in gallery_id:
            raise HTTPException(status_code=422, detail="valid development gallery required")
        DevelopmentStore().create_gallery(gallery_id, body.authorization_ref)
        return {"gallery_id": gallery_id, "status": "registered"}

    @app.post("/development/participants/{participant_id}")
    def register_participant(participant_id: str, body: ParticipantRequest, x_dev_face_secret: str | None = Header(default=None)):
        _auth(secret, x_dev_face_secret)
        if not participant_id.startswith("dev-participant-") or not body.adult_fixture:
            raise HTTPException(status_code=422, detail="authorized adult development participant required")
        DevelopmentStore().create_participant(participant_id, body.authorization_ref, adult_fixture=True)
        return {"participant_id": participant_id, "authorization_ref": body.authorization_ref, "status": "registered"}

    @app.get("/development/participants/{participant_id}")
    def participant(participant_id: str, x_dev_face_secret: str | None = Header(default=None)):
        _auth(secret, x_dev_face_secret)
        result = DevelopmentStore().participant(participant_id)
        if result is None:
            raise HTTPException(status_code=404, detail="participant not found")
        return result

    @app.post("/development/galleries/{gallery_id}/consent")
    def consent(gallery_id: str, body: ConsentRequest, x_dev_face_secret: str | None = Header(default=None)):
        _auth(secret, x_dev_face_secret)
        try:
            return {"consent_id": DevelopmentStore().grant_consent(body.participant_id, gallery_id, body.notice_version), "status": "consented"}
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from None

    @app.post("/development/consent/{consent_id}/withdraw")
    def withdraw(consent_id: str, x_dev_face_secret: str | None = Header(default=None)):
        _auth(secret, x_dev_face_secret)
        try:
            UUID(consent_id)
        except ValueError:
            raise HTTPException(status_code=422, detail="invalid consent id") from None
        DevelopmentStore().withdraw_consent(consent_id)
        return {"status": "withdrawn"}

    @app.post("/development/galleries/{gallery_id}/media/{media_id}/index")
    def index(gallery_id: str, media_id: str, body: IndexRequest, x_dev_face_secret: str | None = Header(default=None)):
        _auth(secret, x_dev_face_secret)
        store = DevelopmentStore()
        try:
            image = base64.b64decode(body.image_base64, validate=True)
            store.register_media(gallery_id, media_id, body.media_revision, image, authorization_ref=body.authorization_ref, model=(body.model_id, body.model_version))
            job_id = store.create_job(gallery_id, media_id, body.media_revision)
            store.update_job(job_id, "processing")
            result = app.state.worker.process(gallery_id, media_id, body.media_revision, participant_id=body.participant_id)
            store.update_job(job_id, result["status"])
            return {"job_id": job_id, **result}
        except (ValueError, base64.binascii.Error) as error:
            if isinstance(error, ValueError) and str(error) == "stale media revision":
                existing = store.existing_job(gallery_id, media_id, body.media_revision)
                if existing is not None:
                    return existing
            if "job_id" in locals():
                store.update_job(job_id, "failed", str(error)[:120])
            raise HTTPException(status_code=422, detail=str(error)) from None
        except Exception as error:
            if "job_id" in locals():
                store.update_job(job_id, "failed", type(error).__name__)
            raise HTTPException(status_code=503, detail="development indexing unavailable") from None

    @app.post("/development/galleries/{gallery_id}/media/{media_id}/replace")
    def replace(gallery_id: str, media_id: str, body: MediaLifecycleRequest, x_dev_face_secret: str | None = Header(default=None)):
        _auth(secret, x_dev_face_secret)
        store = DevelopmentStore()
        try:
            image = base64.b64decode(body.image_base64, validate=True)
            store.require_active_consent(body.participant_id, gallery_id)
            store.replace_media(gallery_id, media_id, body.media_revision, image, authorization_ref=body.authorization_ref, model=(body.model_id, body.model_version))
            job_id = store.create_job(gallery_id, media_id, body.media_revision)
            store.update_job(job_id, "processing")
            result = app.state.worker.process(gallery_id, media_id, body.media_revision, participant_id=body.participant_id)
            store.update_job(job_id, result["status"])
            return {"status": "replaced", "media_id": media_id, "media_revision": body.media_revision, "job_id": job_id}
        except (ValueError, base64.binascii.Error) as error:
            if isinstance(error, ValueError) and str(error) == "stale media revision":
                existing = store.existing_job(gallery_id, media_id, body.media_revision)
                if existing is not None:
                    return {"status": "replaced", "media_id": media_id, "media_revision": body.media_revision, "job_id": existing["job_id"]}
            if "job_id" in locals():
                store.update_job(job_id, "failed", str(error)[:120])
            raise HTTPException(status_code=422, detail=str(error)) from None
        except Exception as error:
            if "job_id" in locals():
                store.update_job(job_id, "failed", type(error).__name__)
            raise HTTPException(status_code=503, detail="development indexing unavailable") from None

    @app.delete("/development/galleries/{gallery_id}/media/{media_id}")
    def delete(gallery_id: str, media_id: str, x_dev_face_secret: str | None = Header(default=None)):
        _auth(secret, x_dev_face_secret)
        DevelopmentStore().invalidate_media(gallery_id, media_id)
        return {"status": "deleted", "media_id": media_id}

    @app.get("/development/jobs/{job_id}")
    def job(job_id: str, x_dev_face_secret: str | None = Header(default=None)):
        _auth(secret, x_dev_face_secret)
        result = DevelopmentStore().get_job(job_id)
        if result is None:
            raise HTTPException(status_code=404, detail="job not found")
        return result

    @app.post("/development/galleries/{gallery_id}/search")
    def search(gallery_id: str, body: SearchRequest, x_dev_face_secret: str | None = Header(default=None)):
        _auth(secret, x_dev_face_secret)
        try:
            image = base64.b64decode(body.selfie_base64, validate=True)
            return app.state.search.search(gallery_id, body.participant_id, body.consent_id, image, model=(body.model_id, body.model_version), threshold=body.threshold)
        except YuNetError:
            raise HTTPException(status_code=503, detail="face_detector_unavailable") from None
        except (ValueError, base64.binascii.Error) as error:
            raise HTTPException(status_code=422, detail=str(error)) from None

    return app


app = create_app()
