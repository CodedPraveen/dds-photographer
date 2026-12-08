"""Synthetic-only QR delivery and personalized result lifecycle prototype."""

from dataclasses import dataclass, field
import base64
import binascii
import hashlib
import hmac
import json
import time
from threading import RLock
from uuid import uuid4

import cv2
from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, Response

from .phase4_prototype import Phase4Prototype, PrototypeError
from .isolation import check_environment


QR_LIFETIME = 30 * 24 * 60 * 60
RESULT_LIFETIME = 15 * 60


@dataclass
class QRRecord:
    gallery: str
    token: str
    created: float
    revoked: bool = False


@dataclass
class ResultCollection:
    gallery: str
    visitor: str
    media: tuple[str, ...]
    expires: float


class QRPrototype:
    """Operator-provisioned synthetic QR records; no production admin bridge."""

    def __init__(self, visitor_prototype: Phase4Prototype, *, base_url="http://evaluation.invalid/gallery", secret=None, clock=time.time):
        check_environment()
        self.visitor = visitor_prototype
        self.base_url = base_url.rstrip("/")
        self.secret = secret or b"synthetic-evaluation-qr-secret"
        self.clock = clock
        self.qrs: dict[str, QRRecord] = {}
        self.results: dict[str, ResultCollection] = {}
        self.lock = RLock()

    def _sign(self, gallery, nonce):
        raw = f"{gallery}:{nonce}".encode()
        sig = hmac.new(self.secret, raw, hashlib.sha256).digest()
        return base64.urlsafe_b64encode(raw + sig).decode().rstrip("=")

    def _read(self, token):
        try:
            data = base64.urlsafe_b64decode(token + "=" * (-len(token) % 4))
            if len(data) <= hashlib.sha256().digest_size:
                raise ValueError
            raw, encoded_sig = data[:-hashlib.sha256().digest_size], data[-hashlib.sha256().digest_size:]
            gallery, nonce = raw.decode().split(":", 1)
            expected = hmac.new(self.secret, raw, hashlib.sha256).digest()
            if not hmac.compare_digest(expected, encoded_sig):
                raise ValueError
            return gallery, nonce
        except (ValueError, UnicodeError, binascii.Error):
            raise PrototypeError("invalid_qr") from None

    def generate(self, gallery, *, admin_authorized: bool, now=None):
        if admin_authorized is not True:
            raise PrototypeError("admin_authorization_required")
        self.visitor.faces.validate_scope(gallery)
        now = self.clock() if now is None else now
        with self.lock:
            for record in self.qrs.values():
                if record.gallery == gallery and not record.revoked:
                    record.revoked = True
            nonce = uuid4().hex
            token = self._sign(gallery, nonce)
            self.qrs[token] = QRRecord(gallery, token, now)
            url = f"{self.base_url}/{token}"
            return {"gallery_id": gallery, "url": url, "token": token,
                    "status": "active", "created_at": now, "expires_at": now + QR_LIFETIME,
                    "qr_png": self._png(url)}

    @staticmethod
    def _png(value):
        encoder = cv2.QRCodeEncoder_create()
        image = encoder.encode(value)
        ok, encoded = cv2.imencode(".png", image)
        if not ok:
            raise PrototypeError("qr_generation_failed")
        return bytes(encoded)

    def resolve(self, token, *, now=None):
        now = self.clock() if now is None else now
        with self.lock:
            record = self.qrs.get(token)
            if record is None:
                # Verify the signature before reporting a forged token.
                self._read(token)
                raise PrototypeError("qr_expired_or_revoked")
            if record.revoked or now >= record.created + QR_LIFETIME:
                raise PrototypeError("qr_expired_or_revoked")
            gallery, nonce = self._read(token)
            if gallery != record.gallery or not nonce:
                raise PrototypeError("invalid_qr")
            return {"gallery_id": gallery, "token": token, "status": "active", "expires_at": record.created + QR_LIFETIME}

    def revoke(self, token, *, admin_authorized: bool):
        if admin_authorized is not True:
            raise PrototypeError("admin_authorization_required")
        with self.lock:
            record = self.qrs.get(token)
            if record is None:
                raise PrototypeError("invalid_qr")
            record.revoked = True
            return {"status": "revoked", "gallery_id": record.gallery}

    def personalized(self, session_token, gallery, *, face_index=None, offset=0, limit=20):
        with self.lock:
            result = self.visitor.run_search(session_token, gallery, face_index, offset=offset, limit=limit)
            key = uuid4().hex
            media = tuple(item["media_id"] for item in result["results"])
            self.results[key] = ResultCollection(gallery, self.visitor.sessions[session_token].visitor,
                                                 media, self.clock() + RESULT_LIFETIME)
            return {"collection_id": key, "expires_at": self.results[key].expires, **result}

    def collection(self, key, session_token, gallery):
        with self.lock:
            item = self.results.get(key)
            session = self.visitor._session(session_token, gallery)
            if item is None or item.gallery != gallery or item.visitor != session.visitor or self.clock() >= item.expires:
                self.results.pop(key, None)
                raise PrototypeError("personalized_results_expired")
            return {"collection_id": key, "gallery_id": gallery, "media_ids": item.media,
                    "expires_at": item.expires}

    def clear(self, key, session_token, gallery):
        with self.lock:
            self.visitor._session(session_token, gallery)
            item = self.results.get(key)
            if item and item.gallery == gallery and item.visitor == self.visitor.sessions[session_token].visitor:
                self.results.pop(key, None)
            return {"status": "cleared"}

    def purge(self):
        with self.lock:
            now = self.clock()
            for key, item in list(self.results.items()):
                if now >= item.expires:
                    del self.results[key]


def create_app(prototype: QRPrototype, *, admin_authorized=False):
    """Internal evaluator app; never mounted by Next.js or exposed publicly."""
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def guard(request: Request, call_next):
        try:
            check_environment()
            if request.client is None or request.client.host != "127.0.0.1":
                raise PrototypeError("internal_evaluation_only")
            response = await call_next(request)
            response.headers["Cache-Control"] = "no-store"
            return response
        except PrototypeError as error:
            return JSONResponse({"code": str(error)}, status_code=403, headers={"Cache-Control": "no-store"})

    @app.get("/admin/qr/{gallery}")
    async def generate(gallery):
        data = prototype.generate(gallery, admin_authorized=admin_authorized)
        body = {key: value for key, value in data.items() if key != "qr_png"}
        body["qr_png_base64"] = base64.b64encode(data["qr_png"]).decode()
        return JSONResponse(body)

    @app.post("/admin/qr/revoke/{token}")
    async def revoke(token):
        return prototype.revoke(token, admin_authorized=admin_authorized)

    @app.get("/qr/{token}")
    async def resolve(token):
        return prototype.resolve(token)

    @app.get("/qr/{token}/landing")
    async def landing(token):
        info = prototype.resolve(token)
        return HTMLResponse(f"<main><h1>Private gallery</h1><p>Gallery {info['gallery_id']}</p><p>QR access does not bypass gallery authorization.</p></main>")

    return app
