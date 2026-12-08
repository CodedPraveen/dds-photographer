from concurrent.futures import ThreadPoolExecutor
import json
import time
from uuid import uuid4

import cv2
import numpy as np
import psycopg
import pytest

from evaluation.engine import EvaluationImage, FaceProcessingEngine, ProcessingCode, ScanResult
from evaluation.indexing import IndexingError, IndexingStore, IndexingWorker
from evaluation.migrate_postgres import migrate
from evaluation.postgres import connect
from evaluation.tests.test_accuracy_gallery import detection, scan
from evaluation.tests.test_engine import FIXTURE, ROOT, png
from evaluation.tests.test_postgres_persistence import database


MODEL = ("sface", "2021dec")
VECTOR = np.eye(1, 128, dtype=np.float32)[0]
BOX = (1, 1, 3, 3)
IMAGE = EvaluationImage(png(np.zeros((320, 320, 3), dtype=np.uint8)), True)
GOOD = scan(detection(0, BOX, VECTOR))


@pytest.fixture
def store(database):
    migrate()
    store = IndexingStore()
    galleries = (f"synthetic-index-{uuid4().hex}", f"synthetic-other-{uuid4().hex}")
    for gallery in galleries:
        store.register_gallery(gallery)
    yield store, *galleries
    # Exact fixture scopes only, inside the guarded disposable database.
    with connect() as connection:
        for gallery in galleries:
            connection.execute("DELETE FROM ai_private.evaluation_face_records WHERE gallery_id=%s", (gallery,))
            connection.execute("UPDATE ai_private.evaluation_index_media SET desired_job=NULL WHERE gallery_id=%s", (gallery,))
            for table in ("evaluation_index_jobs", "evaluation_index_media", "evaluation_index_events", "evaluation_index_galleries"):
                connection.execute(f"DELETE FROM ai_private.{table} WHERE gallery_id=%s", (gallery,))


def prepare(store, model=MODEL, **kwargs):
    repo, gallery, _ = store
    repo.register_media(gallery, "synthetic-photo", IMAGE, synthetic=True)
    return repo.enqueue(gallery, "synthetic-photo", model, **kwargs)


def job_state(job):
    with connect() as connection:
        return connection.execute("SELECT status,attempts,result_code FROM ai_private.evaluation_index_jobs WHERE id=%s", (job,)).fetchone()


def expire(job):
    with connect() as connection:
        connection.execute("UPDATE ai_private.evaluation_index_jobs SET lease_until=clock_timestamp()-interval '1 second' WHERE id=%s", (job,))


def test_registration_readiness_and_missing_scopes(store):
    repo, gallery, _ = store
    with pytest.raises(IndexingError, match="unavailable"):
        repo.enqueue(gallery, "synthetic-missing", MODEL)
    with pytest.raises(IndexingError, match="missing"):
        repo.register_media("synthetic-missing", "synthetic-photo", IMAGE, synthetic=True)
    repo.register_media(gallery, "synthetic-photo", IMAGE, synthetic=True, ready=False)
    with pytest.raises(IndexingError, match="unavailable"):
        repo.enqueue(gallery, "synthetic-photo", MODEL)
    repo.register_media(gallery, "synthetic-photo", IMAGE, synthetic=True)
    assert repo.enqueue(gallery, "synthetic-photo", MODEL)


def test_concurrent_enqueue_is_idempotent_and_claim_is_exclusive(store):
    repo, gallery, _ = store
    prepare(store)
    with ThreadPoolExecutor(max_workers=3) as pool:
        jobs = list(pool.map(lambda _: repo.enqueue(gallery, "synthetic-photo", MODEL), range(3)))
        claims = list(pool.map(lambda _: repo.claim(MODEL), range(3)))
    assert len(set(jobs)) == 1
    assert sum(claim is not None for claim in claims) == 1
    claim = next(claim for claim in claims if claim)
    assert repo.finish(claim, GOOD, 1)
    assert not repo.finish(claim, GOOD, 1)
    assert repo.enqueue(gallery, "synthetic-photo", MODEL) == jobs[0]
    assert repo.report(gallery)["attempts"] == 1


def test_multi_face_partial_status_bounds_and_report_privacy(store):
    repo, gallery, _ = store
    job = prepare(store)
    claim = repo.claim(MODEL)
    partial = scan(detection(0, BOX, VECTOR), detection(1, (4, 1, 3, 3), None))
    assert repo.finish(claim, partial, 12)
    assert job_state(job) == ("partial", 1, "ok")
    status = repo.media_status(gallery, "synthetic-photo")
    assert [face["status"] for face in status["faces"]] == ["ok", "embedding_failed"]
    assert status["faces"][0]["bbox"] == list(BOX)
    assert len({face["face_id"] for face in status["faces"]}) == 2
    assert "embedding" not in json.dumps(status).replace("embedding_failed", "")
    report = repo.report(gallery)
    assert report["currently_indexed_media"] == 1
    assert report["models"] == [{"id": "sface", "version": "2021dec", "faces": 2}]
    assert report["recorded_duration_ms"] == 12


@pytest.mark.parametrize("result,status", [
    (ScanResult(ProcessingCode.NO_FACE, 0), "succeeded"),
    (ScanResult(ProcessingCode.INVALID_IMAGE), "failed"),
    (ScanResult(ProcessingCode.UNAUTHORIZED), "failed"),
    (scan(detection(0, BOX, None)), "partial"),
])
def test_image_outcomes(store, result, status):
    repo, _, _ = store
    job = prepare(store)
    assert repo.finish(repo.claim(MODEL), result, 1)
    assert job_state(job)[0] == status


def test_retry_budget_delay_and_terminal_failure(store):
    repo, gallery, _ = store
    job = prepare(store, max_attempts=2)
    assert repo.finish(repo.claim(MODEL), ScanResult(ProcessingCode.DETECTION_FAILED), 2, retry_seconds=100)
    assert repo.claim(MODEL) is None
    with connect() as connection:
        connection.execute("UPDATE ai_private.evaluation_index_jobs SET available_at=clock_timestamp() WHERE id=%s", (job,))
    assert repo.finish(repo.claim(MODEL), ScanResult(ProcessingCode.DETECTION_FAILED), 3)
    assert job_state(job) == ("failed", 2, "detection_failed")
    assert repo.claim(MODEL) is None
    assert repo.report(gallery)["retries"] == 1
    assert repo.report(gallery)["recorded_duration_ms"] == 5


def test_retry_then_success(store):
    repo, _, _ = store
    job = prepare(store)
    repo.finish(repo.claim(MODEL), ScanResult(ProcessingCode.DETECTION_FAILED), 1, retry_seconds=0)
    repo.finish(repo.claim(MODEL), GOOD, 1)
    assert job_state(job) == ("succeeded", 2, "ok")


def test_lease_recovery_and_stale_worker_fence(store):
    repo, _, _ = store
    job = prepare(store)
    old = repo.claim(MODEL)
    assert repo.renew(old, 60)
    expire(job)
    assert not repo.renew(old, 60)
    assert not repo.finish(old, GOOD, 1)
    new = repo.claim(MODEL)
    assert new["token"] != old["token"]
    assert not repo.finish(old, GOOD, 1)
    assert repo.finish(new, GOOD, 1)
    assert job_state(job)[1] == 2


def test_crash_lease_exhaustion(store):
    repo, _, _ = store
    job = prepare(store, max_attempts=1)
    repo.claim(MODEL)
    expire(job)
    assert repo.claim(MODEL) is None
    assert job_state(job) == ("failed", 1, "lease_exhausted")


@pytest.mark.parametrize("action", ["delete_media", "delete_gallery", "replace"])
def test_lifecycle_blocks_inflight_workers_and_preserves_other_gallery(store, action):
    repo, gallery, other = store
    job = prepare(store)
    old = repo.claim(MODEL)
    repo.register_media(other, "synthetic-photo", IMAGE, synthetic=True)
    repo.enqueue(other, "synthetic-photo", MODEL)
    repo.finish(repo.claim(MODEL), GOOD, 1)
    if action == "replace":
        replacement = EvaluationImage(png(np.ones((8, 8, 3), dtype=np.uint8)), True)
        repo.register_media(gallery, "synthetic-photo", replacement, synthetic=True)
    elif action == "delete_media":
        repo.delete_media(gallery, "synthetic-photo")
    else:
        repo.delete_gallery(gallery)
    assert not repo.finish(old, GOOD, 1)
    assert job_state(job)[0] == "cancelled"
    assert repo.faces.load_gallery(gallery) == ()
    assert len(repo.faces.load_gallery(other)) == 1
    assert repo.report(gallery)["currently_indexed_media"] == 0
    if action == "delete_gallery":
        repo.register_gallery(gallery)
        with pytest.raises(IndexingError):
            repo.register_media(gallery, "synthetic-photo", IMAGE, synthetic=True)


def test_completed_source_replacement_invalidates_faces_and_reindexes(store):
    repo, gallery, _ = store
    old_id = prepare(store)
    repo.finish(repo.claim(MODEL), GOOD, 1)
    repo.register_media(gallery, "synthetic-photo", IMAGE, synthetic=True)
    assert repo.enqueue(gallery, "synthetic-photo", MODEL) == old_id
    replacement = EvaluationImage(png(np.ones((8, 8, 3), dtype=np.uint8)), True)
    repo.register_media(gallery, "synthetic-photo", replacement, synthetic=True)
    assert repo.faces.load_gallery(gallery) == ()
    new_id = repo.enqueue(gallery, "synthetic-photo", MODEL)
    assert new_id != old_id
    repo.finish(repo.claim(MODEL), GOOD, 1)
    repo.delete_media(gallery, "synthetic-photo")
    assert repo.faces.load_gallery(gallery) == ()
    assert repo.media_status(gallery, "synthetic-photo")["faces"] == []
    with connect() as connection:
        assert connection.execute("SELECT image IS NULL FROM ai_private.evaluation_index_media WHERE gallery_id=%s", (gallery,)).fetchone() == (True,)


def test_model_upgrade_and_explicit_reindex_keys_fence_old_jobs(store):
    repo, gallery, _ = store
    prepare(store)
    old = repo.claim(MODEL)
    upgrade = ("sface", "synthetic-upgrade")
    job = repo.enqueue(gallery, "synthetic-photo", upgrade)
    assert not repo.finish(old, GOOD, 1)
    assert repo.claim(MODEL) is None
    repo.finish(repo.claim(upgrade), GOOD, 1)
    assert len(repo.faces.load_gallery(gallery, model=upgrade)) == 1
    assert repo.faces.load_gallery(gallery, model=MODEL) == ()
    reindex = repo.enqueue(gallery, "synthetic-photo", upgrade, request_key="synthetic-manual-1")
    assert reindex != job
    assert repo.enqueue(gallery, "synthetic-photo", upgrade, request_key="synthetic-manual-1") == reindex
    repo.finish(repo.claim(upgrade), GOOD, 1)
    assert len(repo.faces.load_gallery(gallery)) == 1


def test_detection_failure_preserves_last_committed_index(store):
    repo, gallery, _ = store
    prepare(store)
    repo.finish(repo.claim(MODEL), GOOD, 1)
    repo.enqueue(gallery, "synthetic-photo", MODEL, request_key="synthetic-rescan", max_attempts=1)
    repo.finish(repo.claim(MODEL), ScanResult(ProcessingCode.DETECTION_FAILED), 1)
    assert len(repo.faces.load_gallery(gallery)) == 1
    assert repo.media_status(gallery, "synthetic-photo")["job_status"] == "failed"


def test_database_failure_rolls_back_faces_details_and_job_transition(store):
    repo, gallery, _ = store
    prepare(store)
    repo.finish(repo.claim(MODEL), GOOD, 1)
    job = repo.enqueue(gallery, "synthetic-photo", MODEL, request_key="synthetic-bad-result")
    claimed = repo.claim(MODEL)
    malformed = scan(detection(0, (0, 0, -1, 2), VECTOR))
    with pytest.raises(psycopg.errors.CheckViolation):
        repo.finish(claimed, malformed, 1)
    assert job_state(job)[0] == "running"
    assert repo.media_status(gallery, "synthetic-photo")["faces"][0]["bbox"] == list(BOX)
    assert len(repo.faces.load_gallery(gallery)) == 1
    expire(job)
    assert repo.finish(repo.claim(MODEL), GOOD, 1)


def test_worker_uses_existing_real_engine_and_pinned_models(store):
    repo, gallery, _ = store
    engine = FaceProcessingEngine(ROOT / "models.json", ROOT / "models")
    worker = IndexingWorker(engine, repo, retry_seconds=0)
    portrait = cv2.imdecode(np.frombuffer(FIXTURE.read_bytes(), dtype=np.uint8), cv2.IMREAD_UNCHANGED)
    portrait = cv2.resize(portrait, (320, 320), interpolation=cv2.INTER_AREA)
    for media, image in (("synthetic-portrait", png(portrait)),
                         ("synthetic-double", png(np.concatenate([portrait, portrait], axis=1))),
                         ("synthetic-empty", IMAGE.data), ("synthetic-corrupt", b"not-a-png")):
        repo.register_media(gallery, media, EvaluationImage(image, True), synthetic=True)
        repo.enqueue(gallery, media, engine.recognition_model)
        assert worker.run_once()
    assert repo.media_status(gallery, "synthetic-portrait")["job_status"] == "succeeded"
    assert len(repo.media_status(gallery, "synthetic-portrait")["faces"]) == 1
    assert len(repo.media_status(gallery, "synthetic-double")["faces"]) == 2
    assert repo.media_status(gallery, "synthetic-empty")["result_code"] == "no_face"
    assert repo.media_status(gallery, "synthetic-corrupt")["result_code"] == "invalid_image"
    assert worker.run_once() is False


def test_background_thread_persists_work_without_blocking_registration(store):
    repo, gallery, _ = store
    engine = FaceProcessingEngine(ROOT / "models.json", ROOT / "models")
    worker = IndexingWorker(engine, repo)
    prepare(store)
    worker.start()
    try:
        deadline = time.monotonic() + 5
        while repo.media_status(gallery, "synthetic-photo")["job_status"] != "succeeded":
            assert time.monotonic() < deadline
            worker.stop_event.wait(.05)
        assert worker.failure is None
    finally:
        assert worker.stop()


def test_cli_lifecycle_uses_same_isolated_store(store, monkeypatch, capsys):
    from evaluation import indexing_cli
    repo, gallery, _ = store
    def command(*args):
        monkeypatch.setattr("sys.argv", ["indexing_cli", *args])
        indexing_cli.main()
        return json.loads(capsys.readouterr().out)
    command("register-media", gallery, "synthetic-cli", str(FIXTURE.parent), FIXTURE.name,
            "--synthetic", "--authorized")
    job = command("enqueue", gallery, "synthetic-cli")
    assert command("enqueue", gallery, "synthetic-cli") == job
    assert command("work", "--once")["claimed"] is True
    # The generated original contains metadata and is correctly rejected by the strict parser.
    assert command("status", gallery, "synthetic-cli")["result_code"] == "invalid_image"
    assert command("report", gallery)["jobs"]["failed"] == 1
    command("delete-media", gallery, "synthetic-cli")
    assert repo.media_status(gallery, "synthetic-cli")["ready"] is False
