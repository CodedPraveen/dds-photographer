from datetime import datetime, timezone
import json
from pathlib import Path

import numpy as np
import pytest

from evaluation import staged_evaluation as workflow
from evaluation import accuracy_gallery
from evaluation.artifacts import sha256_file
from evaluation.dataset import DatasetError
from evaluation.tests.test_dataset_intake import cohorts
from evaluation.tests.test_dataset_readiness import annotated, prepared
from evaluation.tests.test_accuracy_gallery import detection, scan


@pytest.fixture
def setup(cohorts, monkeypatch, tmp_path):
    responses = {}
    for path, root, manifest in cohorts:
        path.write_text(json.dumps(manifest))
        for case in manifest["cases"]:
            faces = []
            for index, face in enumerate(case["labels"]["faces"]):
                position = int(face["subject"][-1])
                vector = np.eye(2, 128, dtype=np.float32)[position]
                faces.append(detection(index, tuple(face["bbox"]), vector))
            responses[(root / case["path"]).read_bytes()] = scan(*faces)
    class Engine:
        def scan(self, image):
            return responses[image.data]
    monkeypatch.setattr(workflow, "FaceProcessingEngine", lambda *_: Engine())
    monkeypatch.setattr(workflow, "check_environment", lambda **_: None)
    return cohorts, workflow.configuration([0], [1, 5], .55, [])


def create_freeze(setup, tmp_path):
    inputs, config = setup
    cal_path, cal_root, _ = inputs[0]
    eval_path, _, eval_manifest = inputs[1]
    report = workflow.calibrate(cal_path, cal_root, config)
    report_path = tmp_path / "calibration-report.json"
    report_path.write_text(json.dumps(report))
    freeze = workflow.draft_freeze(report_path, eval_manifest["dataset_id"], sha256_file(eval_path))
    return freeze


def attest(freeze, path):
    # Test-only attestation, never an actual human approval.
    freeze["approval"] = {"status": "approved", "approver": "synthetic-test-reviewer",
                          "approved_at_utc": datetime.now(timezone.utc).isoformat(),
                          "evidence_reference": "synthetic-test-evidence-only"}
    path.write_text(json.dumps(freeze))
    return sha256_file(path)


def test_calibration_never_opens_held_out_data(setup, monkeypatch):
    inputs, config = setup
    eval_root = inputs[1][1]
    original = Path.open
    def guarded(path, *args, **kwargs):
        if path == eval_root or eval_root in path.parents:
            pytest.fail("held-out data opened during calibration")
        return original(path, *args, **kwargs)
    monkeypatch.setattr(Path, "open", guarded)
    report = workflow.calibrate(inputs[0][0], inputs[0][1], config)
    assert "evaluation" not in report
    assert set(report["readiness"]["splits"]) == {"calibration"}
    assert set(report["readiness"]["image_checksums"]) == {"calibration"}
    assert report["thresholds"]["0"] == 1


def test_mixed_manifest_rejected_before_any_image_access(setup, monkeypatch):
    inputs, config = setup
    manifest = inputs[0][2]
    manifest["cases"][0]["labels"]["split"] = "evaluation"
    inputs[0][0].write_text(json.dumps(manifest))
    monkeypatch.setattr(workflow, "audit_dataset", lambda *_ , **__: pytest.fail("image loader called"))
    with pytest.raises(DatasetError, match="unexpected split"):
        workflow.calibrate(inputs[0][0], inputs[0][1], config)


def test_draft_is_unapproved_and_rejected_before_heldout_access(setup, tmp_path, monkeypatch):
    freeze = create_freeze(setup, tmp_path)
    assert freeze["approval"]["status"] == "unapproved"
    assert freeze["approval"]["approver"] is None
    path = tmp_path / "freeze.json"
    path.write_text(json.dumps(freeze))
    monkeypatch.setattr(workflow, "cohort", lambda *_: pytest.fail("held-out manifest read"))
    with pytest.raises(DatasetError, match="approval"):
        workflow.evaluate(tmp_path / "absent.json", tmp_path, path, sha256_file(path))


def test_approved_freeze_allows_only_final_metrics(setup, tmp_path):
    freeze = create_freeze(setup, tmp_path)
    path = tmp_path / "freeze.json"
    pin = attest(freeze, path)
    inputs, _ = setup
    result = workflow.evaluate(inputs[1][0], inputs[1][1], path, pin)
    assert result["workflow"] == "held_out_evaluation"
    assert result["frozen_metrics"]["0"]["verification"]["tar"] == 1
    assert result["frozen_metrics"]["0"]["verification"]["far"] == 0
    assert "verification" not in result["evaluation"]
    assert "genuine_scores" not in json.dumps(result)
    assert "operating_points" not in json.dumps(result)


@pytest.mark.parametrize("change", ["altered", "model", "config", "dataset", "identity", "threshold", "evidence"])
def test_invalid_or_mismatched_freeze_rejected(setup, tmp_path, change):
    freeze = create_freeze(setup, tmp_path)
    path = tmp_path / "freeze.json"
    pin = attest(freeze, path)
    if change == "model":
        freeze["runtime"]["models"]["sface"]["version"] = "wrong"
    elif change == "config":
        freeze["configuration"]["comparison"] = "score > threshold"
    elif change == "dataset":
        freeze["evaluation"]["manifest_sha256"] = "0" * 64
    elif change == "identity":
        freeze["evaluation"]["dataset_id"] = "wrong"
    elif change in ("threshold", "altered"):
        freeze["thresholds"]["0"] = 2
    else:
        freeze["approval"]["evidence_reference"] = None
    path.write_text(json.dumps(freeze))
    if change != "altered":
        pin = sha256_file(path)
    with pytest.raises(DatasetError):
        workflow.evaluate(setup[0][1][0], setup[0][1][1], path, pin)


@pytest.mark.parametrize("key", ["subjects", "captures", "images"])
def test_cross_cohort_inventory_reuse_rejected(setup, tmp_path, key):
    freeze = create_freeze(setup, tmp_path)
    inputs, _ = setup
    eval_cases = workflow.cohort(inputs[1][0], inputs[1][1], "evaluation", freeze["configuration"])[2]
    freeze["calibration"]["separation_inventory"][key] = workflow.inventory(eval_cases)[key]
    path = tmp_path / "freeze.json"
    pin = attest(freeze, path)
    with pytest.raises(DatasetError, match="separation"):
        workflow.evaluate(inputs[1][0], inputs[1][1], path, pin)


def test_legacy_combined_cli_rejects_authorized_data_before_inference(tmp_path, monkeypatch):
    manifest = tmp_path / "manifest.json"
    manifest.write_text(json.dumps({"dataset_type": "authorized_non_production"}))
    monkeypatch.setattr("sys.argv", ["accuracy_gallery", str(manifest), str(tmp_path), "--far", "0"])
    monkeypatch.setattr(accuracy_gallery, "FaceProcessingEngine", lambda *_: pytest.fail("inference started"))
    with pytest.raises(DatasetError, match="staged_evaluation"):
        accuracy_gallery.main()


def test_missing_freeze_rejected_before_data(setup, tmp_path):
    with pytest.raises(DatasetError, match="unavailable"):
        workflow.evaluate(tmp_path / "missing-data", tmp_path, tmp_path / "missing-freeze", "0" * 64)
