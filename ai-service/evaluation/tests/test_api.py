import asyncio
import base64
import os
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from threading import Event

import cv2
import httpx
import numpy as np
import pytest
from fastapi.testclient import TestClient
from starlette.requests import Request

from evaluation import api
from evaluation.engine import EngineSetupError, ProcessingCode, ProcessingResult
from evaluation.images import ImageError, preprocess_image
from evaluation.tests.test_engine import FIXTURE, png


BASE = f"http://{api.LOOPBACK}:{api.PORT}"
SINGLE = "/internal/v1/process"
BATCH = f"{SINGLE}/batch"
AUTHORIZED_PNG = {"Content-Type": "image/png", "X-Evaluation-Authorized": "true"}
SENSITIVE = "private-exception-marker"


class ControlledEngine:
    def __init__(self):
        self.singles = 0
        self.batch_sizes = []

    def process(self, item):
        self.singles += 1
        return self.result(item)

    def process_batch(self, items):
        self.batch_sizes.append(len(items))
        return tuple(self.result(item) for item in items)

    @staticmethod
    def result(item):
        assert item.authorized_non_production is True
        try:
            image = preprocess_image(item.data)
        except ImageError:
            return ProcessingResult(ProcessingCode.INVALID_IMAGE)
        marker = int(image[0, 0, 0])
        if marker == 0:
            return ProcessingResult(ProcessingCode.NO_FACE, 0, 3.0)
        if marker == 2:
            return ProcessingResult(ProcessingCode.MULTIPLE_FACES, 2, 3.0)
        if marker == 3:
            return ProcessingResult(ProcessingCode.DETECTION_FAILED)
        if marker == 4:
            return ProcessingResult(ProcessingCode.EMBEDDING_FAILED, 1, 3.0, 4.0)
        return ProcessingResult(ProcessingCode.OK, 1, 3.0, 4.0, np.full(128, 98765.5))


def mock_client(factory, peer=api.LOOPBACK):
    return TestClient(api.create_app(factory), base_url=BASE, client=(peer, 30000))


@pytest.fixture
def service():
    engine = ControlledEngine()
    with mock_client(lambda: engine) as client:
        yield client, engine


def image(marker=1):
    return png(np.full((4, 4, 3), marker, np.uint8))


def batch_image(data, authorized=True):
    return {"authorized_non_production": authorized, "image_base64": base64.b64encode(data).decode("ascii")}


def test_health_and_readiness_reuse_single_lifespan_engine():
    constructed = []

    def factory():
        engine = ControlledEngine()
        constructed.append(engine)
        return engine

    with mock_client(factory) as client:
        assert client.get("/health").json() == {"status": "ok", "code": "alive"}
        assert client.get("/ready").json() == {"status": "ok", "code": "ready"}
        for _ in range(2):
            assert client.post(SINGLE, content=image(), headers=AUTHORIZED_PNG).status_code == 200
        assert client.post(BATCH, json={"images": [batch_image(image())]}).status_code == 200
        assert len(constructed) == 1 and constructed[0].singles == 2
        assert constructed[0].batch_sizes == [1]
    assert client.app.state.engine is None


@pytest.mark.parametrize("failure", [EngineSetupError, RuntimeError])
def test_failed_initialization_stays_live_with_safe_unready_response(failure, caplog, capsys):
    def factory():
        raise failure(SENSITIVE)

    with mock_client(factory) as client:
        assert client.get("/health").status_code == 200
        for response in (client.get("/ready"), client.post(SINGLE, content=image(), headers=AUTHORIZED_PNG)):
            assert response.status_code == 503
            assert response.json() == {"status": "error", "code": "engine_unavailable"}
    assert SENSITIVE not in caplog.text + capsys.readouterr().err


@pytest.mark.parametrize("marker,status,code,count", [
    (0, 422, "no_face", 0), (1, 200, "ok", 1), (2, 422, "multiple_faces", 2),
    (3, 500, "detection_failed", None), (4, 500, "embedding_failed", 1),
])
def test_single_processing_contract(service, marker, status, code, count):
    client, _ = service
    response = client.post(SINGLE, content=image(marker), headers=AUTHORIZED_PNG)
    body = response.json()
    assert response.status_code == status and response.headers["cache-control"] == "no-store"
    assert body["code"] == code and body.get("face_count") == count
    assert set(body) <= {"status", "code", "face_count", "detection_ms", "embedding_ms"}
    if count is not None:
        assert body["detection_ms"] == 3.0
    if marker in {1, 4}:
        assert body["embedding_ms"] == 4.0


def test_image_authorization_media_and_invalid_inputs(service):
    client, engine = service
    for headers in ({"Content-Type": "image/png"}, {**AUTHORIZED_PNG, "X-Evaluation-Authorized": "1"}):
        response = client.post(SINGLE, content=image(), headers=headers)
        assert response.status_code == 403 and response.json()["code"] == "unauthorized"
    for headers in ({**AUTHORIZED_PNG, "Content-Type": "image/jpeg"}, {**AUTHORIZED_PNG, "Content-Encoding": "gzip"}):
        response = client.post(SINGLE, content=image(), headers=headers)
        assert response.status_code == 415 and response.json()["code"] == "unsupported_media_type"
    assert engine.singles == 0

    for data in (b"", b"bad PNG", image()[:-1], png(np.zeros((1, 4097, 3), np.uint8))):
        response = client.post(SINGLE, content=data, headers=AUTHORIZED_PNG)
        assert response.status_code == 422 and response.json()["code"] == "invalid_image"


def test_request_caps_abort_before_consuming_the_rest_of_the_stream(monkeypatch):
    def request_for(headers, calls):
        async def receive():
            calls.append(1)
            assert len(calls) < 3, "body reader continued after the cap"
            return {"type": "http.request", "body": b"abc", "more_body": True}

        return Request({"type": "http", "headers": [(b"content-type", b"image/png"), *headers]}, receive)

    calls = []
    with pytest.raises(api.RequestError) as declared:
        asyncio.run(api._read_body(request_for([(b"content-length", b"7")], calls), "image/png", 5))
    assert declared.value.status == 413 and calls == []

    with pytest.raises(api.RequestError) as streamed:
        asyncio.run(api._read_body(request_for([], calls), "image/png", 5))
    assert streamed.value.status == 413 and len(calls) == 2

    monkeypatch.setattr(api, "MAX_BATCH_BODY_BYTES", 10)
    monkeypatch.setattr(api, "MAX_IMAGE_BYTES", 10)
    with mock_client(ControlledEngine) as client:
        assert client.post(SINGLE, content=b"x" * 11, headers=AUTHORIZED_PNG).status_code == 413
        assert client.post(BATCH, json={"images": [batch_image(image())]}).status_code == 413


def test_stream_read_deadline(monkeypatch):
    async def receive():
        await asyncio.Event().wait()

    monkeypatch.setattr(api, "BODY_TIMEOUT_SECONDS", 0)
    request = Request({"type": "http", "headers": [(b"content-type", b"image/png")]}, receive)
    with pytest.raises(api.RequestError) as timeout:
        asyncio.run(api._read_body(request, "image/png", 10))
    assert (timeout.value.status, timeout.value.code) == (408, "request_timeout")


def test_batch_preserves_order_and_handles_unauthorized_and_bad_items(service, monkeypatch):
    client, engine = service
    images = [batch_image(image()), {"image_base64": "AA=="}, batch_image(image(0)),
              {"authorized_non_production": True, "image_base64": "???"}, batch_image(image(2)),
              batch_image(image(4)), batch_image(b"bad PNG"), batch_image(image())]
    response = client.post(BATCH, json={"images": images})
    assert response.status_code == 200 and response.json()["code"] == "batch_processed"
    assert [item["code"] for item in response.json()["results"]] == [
        "ok", "unauthorized", "no_face", "invalid_image", "multiple_faces", "embedding_failed", "invalid_image", "ok",
    ]
    assert engine.batch_sizes == [6]
    assert client.post(BATCH, json={"images": [batch_image(image())] * 16}).status_code == 200
    assert engine.batch_sizes[-1] == 16

    monkeypatch.setattr(api, "MAX_BASE64_IMAGE_LENGTH", 4)
    bad = client.post(BATCH, json={"images": [batch_image(b"123456")]})
    assert bad.json()["results"][0]["code"] == "invalid_image"
    assert engine.batch_sizes == [6, 16]


@pytest.mark.parametrize("payload", [{"images": []}, {"images": [None] * 17}, {"images": "bad"}, [], {}])
def test_invalid_batch_shape_never_reaches_engine(service, payload):
    client, engine = service
    response = client.post(BATCH, json=payload)
    assert response.status_code == 400 and response.json()["code"] == "invalid_batch"
    assert engine.batch_sizes == []


def test_bad_and_ambiguous_json_returns_safe_error(service):
    client, _ = service
    for raw in (b"{", b"\xff", b'{"images":[],"images":[]}'):
        response = client.post(BATCH, content=raw, headers={"Content-Type": "application/json"})
        assert response.status_code == 400 and response.json()["code"] == "invalid_request"


@pytest.mark.parametrize("header,value", [
    ("Origin", "http://127.0.0.1:8000"), ("Sec-Fetch-Site", "same-origin"),
    ("Sec-Fetch-Mode", "cors"), ("Sec-Fetch-Dest", "empty"), ("Sec-Fetch-User", "?1"),
])
def test_local_boundary_blocks_all_browser_indicators(service, header, value):
    client, engine = service
    response = client.post(SINGLE, content=image(), headers={**AUTHORIZED_PNG, header: value})
    assert response.status_code == 403 and response.json()["code"] == "forbidden"
    assert "access-control-allow-origin" not in response.headers and engine.singles == 0
    assert client.post(SINGLE, content=image(), headers=AUTHORIZED_PNG).status_code == 200


def test_local_boundary_blocks_untrusted_peers_and_hosts(service):
    client, _ = service
    for host in ("external.invalid", "localhost", "127.0.0.1:9999"):
        response = client.get("/health", headers={"Host": host})
        assert response.status_code == 403 and "access-control-allow-origin" not in response.headers
    with mock_client(ControlledEngine, peer="192.0.2.1") as remote:
        assert remote.get("/health", headers={"X-Forwarded-For": api.LOOPBACK,
                                              "Forwarded": "for=127.0.0.1"}).status_code == 403
    assert client.get("/docs").status_code == 404
    assert client.get("/openapi.json").status_code == 404


def test_launcher_checks_isolation_and_uses_fixed_loopback_settings(monkeypatch):
    import uvicorn
    from evaluation.isolation import IsolationError

    settings = []
    monkeypatch.setattr(uvicorn, "run", lambda _app, **options: settings.append(options))

    def blocked():
        raise IsolationError("isolation not available")

    monkeypatch.setattr(api, "check_environment", blocked)
    assert api.main() == 2 and settings == []

    monkeypatch.setattr(api, "check_environment", lambda: None)
    assert api.main() == 0
    assert settings[0] == {"host": "127.0.0.1", "port": 8000, "workers": 1, "lifespan": "on",
                           "proxy_headers": False, "access_log": False, "ws": "none", "server_header": False}


def test_processing_limit_keeps_health_available_during_inference(service, monkeypatch):
    client, engine = service
    entered, release = Event(), Event()

    def hold(item):
        entered.set()
        assert release.wait(timeout=10)
        return engine.result(item)

    monkeypatch.setattr(engine, "process", hold)
    with ThreadPoolExecutor(max_workers=1) as pool:
        first = pool.submit(client.post, SINGLE, content=image(), headers=AUTHORIZED_PNG)
        try:
            assert entered.wait(timeout=5)
            busy = client.post(BATCH, json={"images": [batch_image(image())]})
            assert busy.status_code == 503 and busy.json()["code"] == "server_busy"
            assert client.get("/health").status_code == 200
        finally:
            release.set()
        assert first.result(timeout=5).status_code == 200


def test_no_sensitive_data_in_responses_logs_or_files(service, tmp_path, monkeypatch, caplog, capsys):
    client, engine = service
    monkeypatch.chdir(tmp_path)
    secret_header = {**AUTHORIZED_PNG, "Authorization": "Bearer private-credential"}
    response = client.post(SINGLE, headers=secret_header, content=image())
    assert response.status_code == 200

    def fail(_item):
        raise RuntimeError(SENSITIVE + "/path/model.onnx")

    monkeypatch.setattr(engine, "process", fail)
    failed = client.post(SINGLE, headers=secret_header, content=image())
    assert failed.status_code == 500 and failed.json()["code"] == "internal_error"
    captured = capsys.readouterr()
    output = response.text + failed.text + caplog.text + captured.out + captured.err
    for secret in ("98765.5", "private-credential", "embedding\"", "landmark", SENSITIVE, "/path/model.onnx", "Traceback"):
        assert secret not in output
    assert not list(tmp_path.iterdir())


def test_lost_isolation_marks_engine_unavailable(service, monkeypatch):
    client, engine = service

    def blocked(_item):
        raise EngineSetupError(SENSITIVE)

    monkeypatch.setattr(engine, "process", blocked)
    result = client.post(SINGLE, headers=AUTHORIZED_PNG, content=image())
    assert result.status_code == 503 and result.json()["code"] == "engine_unavailable"
    assert client.get("/ready").status_code == 503


@pytest.mark.skipif(os.getenv("DDS_EVALUATION_ISOLATED") != "1", reason="requires isolated Docker")
def test_real_uvicorn_loopback_api_uses_pinned_models():
    with subprocess.Popen([sys.executable, "-m", "evaluation.api"], stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, text=True) as server:
        try:
            with httpx.Client(base_url=BASE, trust_env=False, timeout=4) as client:
                deadline = time.monotonic() + 20
                while True:
                    try:
                        assert client.get("/ready").json() == {"status": "ok", "code": "ready"}
                        break
                    except httpx.ConnectError:
                        if time.monotonic() >= deadline or server.poll() is not None:
                            pytest.fail("loopback server failed to start inside isolated Docker")
                        time.sleep(0.1)

                portrait = cv2.imdecode(np.frombuffer(FIXTURE.read_bytes(), dtype=np.uint8), cv2.IMREAD_UNCHANGED)
                portrait = cv2.resize(portrait, (320, 320), interpolation=cv2.INTER_AREA)
                single = client.post(SINGLE, headers=AUTHORIZED_PNG, content=png(portrait))
                assert single.status_code == 200 and single.json()["face_count"] == 1
                assert "embedding" not in single.json() and "landmarks" not in single.json()

                images = [np.zeros_like(portrait), portrait, np.concatenate([portrait, portrait], axis=1)]
                batch = client.post(BATCH, json={"images": [batch_image(png(value)) for value in images]})
                assert batch.status_code == 200
                assert [item["code"] for item in batch.json()["results"]] == ["no_face", "ok", "multiple_faces"]
        finally:
            server.terminate()
            logs, _ = server.communicate(timeout=10)
    assert f"http://{api.LOOPBACK}:{api.PORT}" in logs
    assert "POST " not in logs and "Traceback" not in logs
