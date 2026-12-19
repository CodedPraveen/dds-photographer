from __future__ import annotations

import asyncio
import base64
import json
import re
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException
from starlette.requests import ClientDisconnect
from starlette.responses import JSONResponse

from .engine import EngineSetupError, EvaluationImage, FaceProcessingEngine, MAX_BATCH_SIZE, ProcessingCode, ProcessingResult
from .images import MAX_IMAGE_BYTES
from .isolation import IsolationError, check_environment


LOOPBACK = "127.0.0.1"
PORT = 8000
MAX_BATCH_BODY_BYTES = 36 * 1024 * 1024
MAX_BASE64_IMAGE_LENGTH = ((MAX_IMAGE_BYTES + 2) // 3) * 4
BODY_TIMEOUT_SECONDS = 10
_MODEL_ROOT = Path(__file__).resolve().parent
_BROWSER_HEADERS = {"origin", "sec-fetch-site", "sec-fetch-mode", "sec-fetch-dest", "sec-fetch-user"}
_RESULT_STATUS = {
    ProcessingCode.OK: 200,
    ProcessingCode.UNAUTHORIZED: 403,
    ProcessingCode.INVALID_IMAGE: 422,
    ProcessingCode.NO_FACE: 422,
    ProcessingCode.MULTIPLE_FACES: 422,
    ProcessingCode.DETECTION_FAILED: 500,
    ProcessingCode.EMBEDDING_FAILED: 500,
    ProcessingCode.PROCESSING_FAILED: 503,
}


class RequestError(Exception):
    def __init__(self, status: int, code: str):
        self.status = status
        self.code = code


def _response(payload: dict, status: int = 200, headers: dict | None = None) -> JSONResponse:
    return JSONResponse(payload, status_code=status, headers={**(headers or {}), "Cache-Control": "no-store"})


def _status(code: str, status: int = 200, headers: dict | None = None) -> JSONResponse:
    return _response({"status": "ok" if status < 400 else "error", "code": code}, status, headers)


def _processing_payload(result: ProcessingResult) -> dict:
    payload = {"status": "ok" if result.code == ProcessingCode.OK else "error", "code": result.code}
    for name in ("face_count", "detection_ms", "embedding_ms"):
        value = getattr(result, name)
        if value is not None:
            payload[name] = value
    return payload


async def _read_body(request: Request, media_type: str, limit: int) -> bytes:
    if ([value.lower() for value in request.headers.getlist("content-type")] != [media_type]
            or request.headers.getlist("content-encoding") not in ([], ["identity"])):
        raise RequestError(415, "unsupported_media_type")
    lengths = request.headers.getlist("content-length")
    if lengths:
        if len(lengths) != 1 or not re.fullmatch(r"[0-9]{1,10}", lengths[0]):
            raise RequestError(400, "invalid_request")
        if int(lengths[0]) > limit:
            raise RequestError(413, "payload_too_large")

    body = bytearray()
    try:
        async with asyncio.timeout(BODY_TIMEOUT_SECONDS):
            async for chunk in request.stream():
                if len(chunk) > limit - len(body):
                    raise RequestError(413, "payload_too_large")
                body.extend(chunk)
    except ClientDisconnect:
        raise RequestError(400, "invalid_request") from None
    except TimeoutError:
        raise RequestError(408, "request_timeout") from None
    return bytes(body)


def _unique_object(pairs: list[tuple]) -> dict:
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("duplicate JSON fields")
    return result


def _batch_item(raw: object) -> EvaluationImage | ProcessingResult:
    if not isinstance(raw, dict):
        return ProcessingResult(ProcessingCode.INVALID_IMAGE)
    if raw.get("authorized_non_production") is not True:
        return ProcessingResult(ProcessingCode.UNAUTHORIZED)
    encoded = raw.get("image_base64")
    if set(raw) != {"authorized_non_production", "image_base64"} or not isinstance(encoded, str):
        return ProcessingResult(ProcessingCode.INVALID_IMAGE)
    if not encoded or len(encoded) > MAX_BASE64_IMAGE_LENGTH:
        return ProcessingResult(ProcessingCode.INVALID_IMAGE)
    try:
        image = base64.b64decode(encoded, validate=True)
    except ValueError:
        return ProcessingResult(ProcessingCode.INVALID_IMAGE)
    if not image or len(image) > MAX_IMAGE_BYTES:
        return ProcessingResult(ProcessingCode.INVALID_IMAGE)
    return EvaluationImage(image, authorized_non_production=True)


def _process_batch(engine: FaceProcessingEngine, body: bytes) -> list[dict]:
    try:
        document = json.loads(body.decode("utf-8"), object_pairs_hook=_unique_object)
    except (ValueError, RecursionError):
        raise RequestError(400, "invalid_request") from None
    if not isinstance(document, dict) or set(document) != {"images"}:
        raise RequestError(400, "invalid_batch")
    raw_images = document["images"]
    if not isinstance(raw_images, list) or not 1 <= len(raw_images) <= MAX_BATCH_SIZE:
        raise RequestError(400, "invalid_batch")

    items = [_batch_item(raw) for raw in raw_images]
    authorized = [item for item in items if isinstance(item, EvaluationImage)]
    processed = iter(engine.process_batch(authorized) if authorized else ())
    return [_processing_payload(next(processed) if isinstance(item, EvaluationImage) else item) for item in items]


def _make_engine() -> FaceProcessingEngine:
    return FaceProcessingEngine(_MODEL_ROOT / "models.json", _MODEL_ROOT / "models")


def create_app(engine_factory=_make_engine) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.processing_lock = asyncio.Lock()
        try:
            app.state.engine = await run_in_threadpool(engine_factory)
        except Exception:
            # Leave liveness available and expose a generic readiness failure.
            app.state.engine = None
        try:
            yield
        finally:
            app.state.engine = None

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None, redirect_slashes=False)

    @app.middleware("http")
    async def guard_requests(request: Request, call_next):
        if (request.client is None or request.client.host != LOOPBACK
                or request.headers.getlist("host") not in ([LOOPBACK], [f"{LOOPBACK}:{PORT}"])
                or any(header in request.headers for header in _BROWSER_HEADERS)):
            return _status("forbidden", 403)
        try:
            return await call_next(request)
        except RequestError as exc:
            return _status(exc.code, exc.status)
        except EngineSetupError:
            request.app.state.engine = None
            return _status("engine_unavailable", 503)
        except Exception:
            return _status("internal_error", 500)

    @app.exception_handler(HTTPException)
    async def safe_http_error(_request: Request, exc: HTTPException):
        code = {404: "not_found", 405: "method_not_allowed"}.get(exc.status_code, "invalid_request")
        return _status(code, exc.status_code, exc.headers)

    @app.get("/health")
    async def health():
        return _status("alive")

    @app.get("/ready")
    async def ready(request: Request):
        if getattr(request.app.state, "engine", None) is None:
            return _status("engine_unavailable", 503)
        return _status("ready")

    async def process_request(request: Request, *, batch: bool) -> JSONResponse:
        if not batch and request.headers.getlist("x-evaluation-authorized") != ["true"]:
            return _status("unauthorized", 403)
        engine = getattr(request.app.state, "engine", None)
        if engine is None:
            return _status("engine_unavailable", 503)

        lock = request.app.state.processing_lock
        if lock.locked():
            return _status("server_busy", 503)
        async with lock:
            if batch:
                body = await _read_body(request, "application/json", MAX_BATCH_BODY_BYTES)
                results = await run_in_threadpool(_process_batch, engine, body)
                return _response({"status": "ok", "code": "batch_processed", "results": results})
            body = await _read_body(request, "image/png", MAX_IMAGE_BYTES)
            result = await run_in_threadpool(engine.process, EvaluationImage(body, authorized_non_production=True))
            return _response(_processing_payload(result), _RESULT_STATUS[result.code])

    @app.post("/internal/v1/process")
    async def process(request: Request):
        return await process_request(request, batch=False)

    @app.post("/internal/v1/process/batch")
    async def process_batch(request: Request):
        return await process_request(request, batch=True)

    return app


def main() -> int:
    try:
        check_environment()
    except IsolationError:
        print("evaluation API requires the isolated container")
        return 2
    import uvicorn

    uvicorn.run(create_app(), host=LOOPBACK, port=PORT, workers=1, lifespan="on",
                proxy_headers=False, access_log=False, ws="none", server_header=False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
