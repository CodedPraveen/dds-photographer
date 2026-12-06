from __future__ import annotations

import json
import logging
import time
import uuid


logger = logging.getLogger("dds_ai.http")
MAX_REQUEST_BODY_BYTES = 0


def error_body(code: str, request_id: str) -> bytes:
    return json.dumps(
        {
            "error": {
                "code": code,
                "message": "The request could not be completed.",
                "request_id": request_id,
            }
        },
        separators=(",", ":"),
    ).encode("utf-8")


class RequestBoundaryMiddleware:
    """Assign safe request IDs and reject bodies while processing is disabled."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request_id = str(uuid.uuid4())
        scope.setdefault("state", {})["request_id"] = request_id
        started = time.perf_counter()
        status_code = 500

        async def safe_send(message):
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message["status"]
                headers = [
                    (key, value)
                    for key, value in message.get("headers", [])
                    if key.lower() not in {b"x-request-id", b"cache-control", b"x-content-type-options"}
                ]
                headers.extend(
                    [
                        (b"x-request-id", request_id.encode("ascii")),
                        (b"cache-control", b"no-store"),
                        (b"x-content-type-options", b"nosniff"),
                    ]
                )
                message["headers"] = headers
            await send(message)

        async def reject(code: str, status: int):
            body = error_body(code, request_id)
            await safe_send(
                {
                    "type": "http.response.start",
                    "status": status,
                    "headers": [(b"content-type", b"application/json")],
                }
            )
            await safe_send(
                {"type": "http.response.body", "body": body, "more_body": False}
            )

        try:
            raw_lengths = [
                value
                for key, value in scope.get("headers", [])
                if key.lower() == b"content-length"
            ]
            if len(raw_lengths) > 1:
                await reject("invalid_request", 400)
                return
            if raw_lengths:
                raw_length = raw_lengths[0]
                if not raw_length or any(byte < 48 or byte > 57 for byte in raw_length):
                    await reject("invalid_request", 400)
                    return
                if len(raw_length) > 10:
                    await reject("payload_too_large", 413)
                    return
                try:
                    declared_length = int(raw_length)
                except (TypeError, ValueError):
                    await reject("invalid_request", 400)
                    return
                if declared_length < 0:
                    await reject("invalid_request", 400)
                    return
                if declared_length > MAX_REQUEST_BODY_BYTES:
                    await reject("payload_too_large", 413)
                    return

            event = await receive()
            if event["type"] == "http.disconnect":
                return
            if event["type"] != "http.request":
                await reject("invalid_request", 400)
                return
            if event.get("body", b"") or event.get("more_body", False):
                await reject("payload_too_large", 413)
                return

            replayed = False

            async def replay_receive():
                nonlocal replayed
                if replayed:
                    return {"type": "http.disconnect"}
                replayed = True
                return {
                    "type": "http.request",
                    "body": b"",
                    "more_body": False,
                }

            await self.app(scope, replay_receive, safe_send)
        finally:
            logger.info(
                "http_request",
                extra={
                    "request_id": request_id,
                    "method": (
                        scope.get("method", "")
                        if scope.get("method")
                        in {"GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"}
                        else "OTHER"
                    ),
                    "status_code": status_code,
                    "duration_ms": round((time.perf_counter() - started) * 1000, 3),
                },
            )
