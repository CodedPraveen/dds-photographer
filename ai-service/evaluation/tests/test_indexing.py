import hashlib
from threading import Event

import psycopg
import pytest

from evaluation.engine import EvaluationImage, ProcessingCode, ScanResult
from evaluation.indexing import IndexingError, IndexingStore, IndexingWorker, model_scope


@pytest.mark.parametrize("synthetic,authorized", [(False, True), (True, False), ("yes", True)])
def test_registration_refuses_missing_authorization_before_database(synthetic, authorized):
    with pytest.raises(IndexingError, match="authorization"):
        IndexingStore().register_media("synthetic-gallery", "synthetic-photo",
                                       EvaluationImage(b"fixture", authorized), synthetic=synthetic)


@pytest.mark.parametrize("model", [None, "sface", ("sface", ""), ("", "v1"), (1, "v1")])
def test_invalid_model_scope(model):
    with pytest.raises(IndexingError):
        model_scope(model)


def test_production_scope_refused():
    with pytest.raises(ValueError, match="synthetic"):
        IndexingStore().register_gallery("production-gallery")


class StubStore:
    def __init__(self, checksum=None):
        self.job = {"image": b"fixture", "checksum": checksum or hashlib.sha256(b"fixture").hexdigest()}
        self.finished = None
        self.renewed = Event()

    def claim(self, model, **kwargs):
        job, self.job = self.job, None
        return job

    def finish(self, job, scan, duration, **kwargs):
        self.finished = scan
        return True

    def renew(self, job, seconds):
        self.renewed.set()
        return True


class StubEngine:
    recognition_model = ("sface", "test-version")

    def scan(self, image):
        assert image.authorized_non_production is True
        return ScanResult(ProcessingCode.NO_FACE, 0)


def test_worker_checks_checksum_without_inference():
    store = StubStore("0" * 64)
    worker = IndexingWorker(None, store)
    worker.engine = StubEngine()
    worker.engine.scan = lambda _: pytest.fail("invalid checksum reached inference")
    assert worker.run_once()
    assert store.finished.code == ProcessingCode.INVALID_IMAGE
    assert not worker.run_once()


def test_worker_isolates_unexpected_model_failure_to_one_media_job():
    store = StubStore()
    engine = StubEngine()

    def broken_scan(_):
        raise RuntimeError("private model failure")

    engine.scan = broken_scan
    worker = IndexingWorker(engine, store)

    assert worker.run_once()
    assert store.finished.code == ProcessingCode.PROCESSING_FAILED
    assert worker.failure is None


def test_worker_thread_renews_and_stops():
    store = StubStore()
    engine = StubEngine()
    def slow_scan(image):
        assert store.renewed.wait(3)
        return ScanResult(ProcessingCode.NO_FACE, 0)
    engine.scan = slow_scan
    worker = IndexingWorker(engine, store, lease_seconds=1)
    worker.start()
    assert store.renewed.wait(3)
    assert worker.stop(3)
    assert store.finished.code == ProcessingCode.NO_FACE
    assert worker.failure is None


def test_transient_database_failure_is_retried_without_secret_messages():
    store = StubStore()
    claim = store.claim
    recovered = Event()
    calls = []
    def flaky_claim(*args, **kwargs):
        calls.append(1)
        if len(calls) == 1:
            raise psycopg.OperationalError("private connection detail")
        recovered.set()
        return claim(*args, **kwargs)
    store.claim = flaky_claim
    worker = IndexingWorker(StubEngine(), store)
    worker.start()
    assert recovered.wait(3)
    assert worker.stop(3)
    assert "private" not in str(worker.failure)


def test_unexpected_model_failure_does_not_stop_worker():
    store = StubStore()
    engine = StubEngine()
    def failure(_):
        raise RuntimeError("private data")
    engine.scan = failure
    worker = IndexingWorker(engine, store)
    worker.start()
    for _ in range(30):
        if store.finished is not None:
            break
        Event().wait(0.1)
    assert worker.stop()
    assert worker.failure is None
    assert store.finished.code == ProcessingCode.PROCESSING_FAILED
