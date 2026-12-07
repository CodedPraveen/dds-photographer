from __future__ import annotations

import asyncio
import json

import pytest
from fastapi.testclient import TestClient

from app.config import (
    ConfigurationError,
    Settings,
    parse_face_search_enabled,
    validate_database_url,
)
from app.core.http import MAX_REQUEST_BODY_BYTES, RequestBoundaryMiddleware
from app.main import app, create_app


def test_root_and_versioned_health_routes():
    with TestClient(app) as client:
        assert client.get("/").json() == {"message": "DDS AI Service is running"}
        assert client.get("/api/v1/health").json() == {
            "status": "ok",
            "service": "dds-ai-service",
        }
        ready = client.get("/api/v1/ready")
        assert ready.status_code == 200
        assert ready.json() == {
            "status": "ok",
            "code": "ready",
            "face_search_enabled": False,
        }


def test_readiness_does_not_connect_to_any_database(monkeypatch):
    from app.db import connection

    def forbidden_database_access():
        raise AssertionError("readiness must not connect to a database")

    monkeypatch.setattr(connection, "check_database_connection", forbidden_database_access)
    with TestClient(app) as client:
        response = client.get("/api/v1/ready")
    assert response.status_code == 200


def test_face_search_flag_defaults_false_and_accepts_explicit_false_values():
    assert parse_face_search_enabled(None) is False
    assert parse_face_search_enabled("false") is False
    assert parse_face_search_enabled("0") is False
    assert MAX_REQUEST_BODY_BYTES == 0


@pytest.mark.parametrize("value", ["true", "1"])
def test_startup_fails_closed_if_face_search_is_enabled(value):
    config = Settings()
    config.FACE_SEARCH_ENABLED = parse_face_search_enabled(value)
    with pytest.raises(ConfigurationError, match="disabled"):
        with TestClient(create_app(config)):
            pytest.fail("service should not start with face search enabled")


def test_invalid_face_search_flag_is_rejected():
    with pytest.raises(ConfigurationError, match="must be true or false"):
        parse_face_search_enabled("yes")


def test_only_health_routes_are_exposed_and_api_docs_are_disabled():
    with TestClient(app) as client:
        assert client.get("/api/v1/health").status_code == 200
        assert client.get("/api/v1/ready").status_code == 200
        for path in ("/api/v1/process", "/api/v1/search", "/api/v1/index", "/api/v1/delete"):
            assert client.post(path).status_code == 404
        for path in ("/docs", "/redoc", "/openapi.json"):
            assert client.get(path).status_code == 404


def test_empty_request_lifecycle_and_readiness_shutdown():
    instance = create_app()
    with TestClient(instance) as client:
        assert instance.state.ready is True
        assert client.get("/api/v1/ready").status_code == 200
    assert instance.state.ready is False


def test_payloads_are_rejected_before_route_dispatch_and_error_is_safe(caplog):
    payload_marker = "synthetic-biometric-marker"
    with TestClient(app) as client:
        response = client.post("/api/v1/not-a-route", content=payload_marker)

    assert response.status_code == 413
    assert response.json()["error"]["code"] == "payload_too_large"
    assert response.json()["error"]["message"] == "The request could not be completed."
    assert payload_marker not in response.text
    assert payload_marker not in caplog.text
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-request-id"] == response.json()["error"]["request_id"]


def test_unknown_route_has_structured_error_and_request_id():
    with TestClient(app) as client:
        response = client.get("/private/path/should-not-be-logged")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
    assert response.json()["error"]["message"] == "The request could not be completed."
    assert response.headers["x-request-id"] == response.json()["error"]["request_id"]


def test_request_validation_error_does_not_echo_invalid_input():
    instance = create_app()

    @instance.get("/synthetic-validation")
    def validate_count(count: int):
        return {"count": count}

    with TestClient(instance) as client:
        response = client.get("/synthetic-validation?count=private-marker")

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_request"
    assert "private-marker" not in response.text


def test_unexpected_failure_hides_exception_text_from_response_and_logs(caplog):
    instance = create_app()

    @instance.get("/synthetic-failure/{secret}")
    def fail(secret: str):
        raise RuntimeError(f"private-marker-{secret}")

    with TestClient(instance, raise_server_exceptions=False) as client:
        response = client.get("/synthetic-failure/never-log-me")

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    assert "never-log-me" not in response.text
    assert "never-log-me" not in caplog.text
    assert "private-marker" not in caplog.text


def test_request_body_middleware_rejects_malformed_content_length_before_reading():
    sent = []
    receive_called = False

    async def app_stub(_scope, _receive, send):
        raise AssertionError("application must not receive malformed request")

    async def receive():
        nonlocal receive_called
        receive_called = True
        return {"type": "http.request", "body": b""}

    async def send(message):
        sent.append(message)

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/v1/health",
        "headers": [(b"content-length", b"invalid")],
        "state": {},
    }
    asyncio.run(RequestBoundaryMiddleware(app_stub)(scope, receive, send))
    assert not receive_called
    assert sent[0]["status"] == 400
    assert json.loads(sent[1]["body"])["error"]["code"] == "invalid_request"


def test_request_body_middleware_rejects_streamed_body_without_content_length():
    sent = []

    async def app_stub(_scope, _receive, send):
        raise AssertionError("application must not receive streamed body")

    async def receive():
        return {"type": "http.request", "body": b"synthetic", "more_body": True}

    async def send(message):
        sent.append(message)

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/v1/process",
        "headers": [],
        "state": {},
    }
    asyncio.run(RequestBoundaryMiddleware(app_stub)(scope, receive, send))
    assert sent[0]["status"] == 413
    assert json.loads(sent[1]["body"])["error"]["code"] == "payload_too_large"


def test_missing_database_configuration_remains_validated():
    settings = Settings()
    settings.AI_DATABASE_URL = None
    with pytest.raises(ConfigurationError, match="not configured"):
        settings.database_url()


def test_missing_migrator_database_configuration_remains_validated():
    settings = Settings()
    settings.AI_MIGRATOR_DATABASE_URL = None
    with pytest.raises(ConfigurationError, match="not configured"):
        settings.migrator_database_url()


def test_invalid_database_url():
    with pytest.raises(ConfigurationError, match="PostgreSQL URL"):
        validate_database_url("https://example.test/db", "AI_DATABASE_URL", False)


def test_valid_database_url_with_tls_remains_accepted():
    value = "postgresql://user:pass@db.example.supabase.co:5432/postgres?sslmode=require"
    assert validate_database_url(value, "AI_DATABASE_URL", True) == value


@pytest.mark.parametrize(
    "value",
    [
        "postgresql://user:pass@db:bad/db",
        "postgresql://user:pass@/db",
        "postgresql://user:pass@db",
        "postgresql://user:pass@db/db?sslmode=require&sslmode=disable",
        "postgresql://user:pass@db/db?ssl=require",
    ],
)
def test_malformed_or_ambiguous_database_urls(value):
    with pytest.raises(ConfigurationError):
        validate_database_url(value, "AI_DATABASE_URL", False)


def test_production_database_url_requires_tls_if_used_by_future_code():
    with pytest.raises(ConfigurationError, match="TLS"):
        validate_database_url(
            "postgresql://user:pass@db.example.test/db",
            "AI_DATABASE_URL",
            True,
        )
