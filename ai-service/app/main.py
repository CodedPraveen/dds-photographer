from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.health import router as health_router
from app.config import Settings, settings
from app.core.http import RequestBoundaryMiddleware
from app.core.logging import setup_logging

setup_logging()
logger = logging.getLogger("dds_ai.http")


def _error_response(
    request: Request,
    code: str,
    status_code: int,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    request_id = getattr(request.state, "request_id", "unavailable")
    return JSONResponse(
        {
            "error": {
                "code": code,
                "message": "The request could not be completed.",
                "request_id": request_id,
            }
        },
        status_code=status_code,
        headers=headers,
    )


def create_app(config: Settings = settings) -> FastAPI:
    @asynccontextmanager
    async def lifespan(application: FastAPI):
        config.validate_service_mode()
        application.state.ready = True
        try:
            yield
        finally:
            application.state.ready = False

    application = FastAPI(
        title=config.APP_NAME,
        version="1.0.0",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )
    application.add_middleware(RequestBoundaryMiddleware)

    @application.exception_handler(StarletteHTTPException)
    async def handle_http_error(request: Request, exc: StarletteHTTPException):
        codes = {
            404: "not_found",
            405: "method_not_allowed",
            503: "service_unavailable",
        }
        return _error_response(
            request,
            codes.get(exc.status_code, "http_error"),
            exc.status_code,
            exc.headers,
        )

    @application.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, _exc: RequestValidationError
    ):
        return _error_response(request, "invalid_request", 422)

    @application.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, _exc: Exception):
        logger.error(
            "request_failed",
            extra={"request_id": getattr(request.state, "request_id", "unavailable")},
        )
        return _error_response(request, "internal_error", 500)

    @application.get("/")
    def root():
        return {"message": "DDS AI Service is running"}

    application.include_router(
        health_router,
        prefix=config.API_PREFIX,
        tags=["Health"],
    )
    return application


app = create_app()
