import json
import os
from dataclasses import replace

import cv2
import numpy as np
import pytest

from evaluation import cli
from evaluation.artifacts import ArtifactError, verify_artifact
from evaluation.cleanup import CleanupError, cleanup_run, cleanup_stale, create_run_dir
from evaluation.dataset import DatasetError, load_dataset, validate_image
from evaluation.sface import SFaceError, evaluate_pairs
from evaluation.tests.test_harness import FakeYuNetCv2, approved_yunet, digest
from evaluation.yunet import YuNetAdapter, YuNetError


@pytest.mark.parametrize("yunet,sface,expected", [
    ("verified", "verified", 0), ("verified", "blocked", 2), ("blocked", "verified", 2),
    ("blocked", "blocked", 2), ("verified", "failed", 2), (None, None, 2), ("verified", None, 2),
])
def test_verify_models_fail_closed_and_emit_one_json(tmp_path, monkeypatch, capsys, yunet, sface, expected):
    approved = approved_yunet(tmp_path)
    models = {}
    for model, status in (("yunet", yunet), ("sface", sface)):
        if status is None:
            continue
        artifact = replace(approved, id=model)
        if status == "blocked":
            artifact = replace(artifact, approval="BLOCKED_LICENSING_PROVENANCE")
        if status == "failed":
            artifact = replace(artifact, sha256="0" * 64)
        models[model] = artifact
    monkeypatch.setattr(cli, "check_environment", lambda **_: None)
    monkeypatch.setattr(cli, "load_manifest", lambda _: models)
    assert cli.main(["verify-models", "--model-dir", str(tmp_path)]) == expected
    captured = capsys.readouterr()
    assert not captured.err and len(captured.out.splitlines()) == 1
    report = json.loads(captured.out)
    assert report["status"] == ("ok" if expected == 0 else "blocked")
    assert {item["id"]: item["status"] for item in report["models"]} == {
        "yunet": yunet or "failed", "sface": sface or "failed",
    }
    for item in report["models"]:
        if item["id"] not in models:
            assert item["error"] == "required model missing"


def test_model_verifier_rejects_missing_and_outside_paths(tmp_path):
    artifact = approved_yunet(tmp_path)
    model_dir = tmp_path / "models"
    model_dir.mkdir()
    for path in (artifact.path, tmp_path / artifact.path, "../" + str(artifact.path)):
        with pytest.raises(ArtifactError, match="missing model artifact"):
            verify_artifact(replace(artifact, path=type(artifact.path)(path)), model_dir)


@pytest.mark.skipif(os.name != "posix", reason="requires Linux symlink semantics")
def test_model_symlink_cannot_select_an_outside_model(tmp_path):
    artifact = approved_yunet(tmp_path)
    model_dir = tmp_path / "models"
    model_dir.mkdir()
    (model_dir / artifact.path).symlink_to(tmp_path / artifact.path)
    with pytest.raises(ArtifactError, match="missing model artifact"):
        verify_artifact(artifact, model_dir)


def write_dataset(tmp_path, relative, checksum, *, kind="synthetic"):
    path = tmp_path / "dataset.json"
    path.write_text(json.dumps({"dataset_id": "controlled", "dataset_type": kind, "authorization": "authorized",
                                "cases": [{"id": "case-a", "path": relative, "eligible": True,
                                           "expected_face_count": 1, "sha256": checksum}]}), encoding="utf-8")
    return path


def test_dataset_checks_hash_and_malformed_metadata(tmp_path):
    source = tmp_path / "fixture.png"
    source.write_bytes(b"synthetic fixture")
    assert load_dataset(write_dataset(tmp_path, source.name, digest(source)), tmp_path)[0]["_path"] == source
    with pytest.raises(DatasetError, match="checksum mismatch"):
        load_dataset(write_dataset(tmp_path, source.name, "0" * 64), tmp_path)
    with pytest.raises(DatasetError, match="not explicitly authorized"):
        load_dataset(write_dataset(tmp_path, source.name, digest(source), kind=[]), tmp_path)
    path = tmp_path / "invalid-encoding.json"
    path.write_bytes(b"\xff")
    with pytest.raises(DatasetError, match="invalid dataset manifest JSON"):
        load_dataset(path, tmp_path)


@pytest.mark.skipif(os.name != "posix", reason="requires Linux symlink semantics")
def test_dataset_rejects_intermediate_and_final_symlinks(tmp_path):
    root = tmp_path / "dataset"
    folder = root / "real"
    folder.mkdir(parents=True)
    source = folder / "fixture.png"
    source.write_bytes(b"synthetic fixture")
    (root / "alias").symlink_to(folder, target_is_directory=True)
    (root / "file-alias.png").symlink_to(source)
    for path in ("alias/fixture.png", "file-alias.png"):
        with pytest.raises(DatasetError, match="symlink"):
            load_dataset(write_dataset(tmp_path, path, digest(source)), root)


@pytest.mark.parametrize("extension", [".jpg", ".png"])
def test_file_based_paths_use_the_same_strict_png_validation(tmp_path, extension):
    source = tmp_path / "fixture.data"
    ok, encoded = cv2.imencode(extension, np.zeros((8, 8, 3), dtype=np.uint8))
    assert ok
    source.write_bytes(encoded.tobytes())
    detector = YuNetAdapter(approved_yunet(tmp_path), tmp_path, cv2_module=FakeYuNetCv2)
    detector.detect_image = lambda image: (int(image.shape == (8, 8, 3)), 0.0, 0.0)
    cases = [{"id": "a", "_path": source}, {"id": "b", "_path": source}]
    pairs = [{"left": "a", "right": "b", "same": True}]
    if extension == ".png":
        validate_image(source)
        assert detector.detect(source)[0] == 1
    else:
        with pytest.raises(DatasetError, match="invalid, corrupt or oversized image"):
            validate_image(source)
        with pytest.raises(YuNetError, match="validation failed"):
            detector.detect(source)
        with pytest.raises(SFaceError, match="invalid image for case"):
            evaluate_pairs(cases, pairs, None, lambda _: pytest.fail("invalid image reached detection"))


def test_cleanup_only_removes_marked_stale_runs(tmp_path):
    stale = create_run_dir(tmp_path)
    active = create_run_dir(tmp_path)
    unrelated = tmp_path / "unrelated"
    legacy_name = tmp_path / "run-123"
    for path in (unrelated, legacy_name):
        path.mkdir()
        (path / "keep").touch()
    for path in (stale, unrelated, legacy_name):
        os.utime(path, (1, 1))
    assert cleanup_stale(tmp_path) == 1
    assert not stale.exists()
    assert active.is_dir()
    assert not cleanup_run(legacy_name)
    assert (unrelated / "keep").is_file() and (legacy_name / "keep").is_file()


def test_stale_cleanup_failure_is_reported_without_path(tmp_path, monkeypatch):
    stale = create_run_dir(tmp_path)
    os.utime(stale, (1, 1))

    def fail(_):
        raise PermissionError("internal-synthetic-path")

    monkeypatch.setattr("evaluation.cleanup.shutil.rmtree", fail)
    with pytest.raises(CleanupError, match="^temporary evaluation cleanup failed$"):
        cleanup_stale(tmp_path)
