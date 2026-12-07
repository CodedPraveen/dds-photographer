import copy
import json

import pytest

from evaluation.dataset_intake import audit_intake
from evaluation.tests.test_dataset_readiness import annotated, prepared, write_image
from evaluation.artifacts import sha256_file


@pytest.fixture
def cohorts(tmp_path, annotated):
    inputs = []
    for offset, cohort in enumerate(("calibration", "evaluation")):
        root = tmp_path / cohort
        root.mkdir()
        manifest = copy.deepcopy(annotated)
        for index, case in enumerate(manifest["cases"]):
            write_image(root / case["path"], 50 + offset * 10 + index)
            case["sha256"] = sha256_file(root / case["path"])
            case["labels"]["split"] = cohort
            case["labels"]["capture_id"] = f"{cohort}-{index}"
            for face in case["labels"]["faces"]:
                face["subject"] = cohort + face["subject"]
        path = root / "manifest.json"
        inputs.append((path, root, manifest))
    return inputs


def run(cohorts):
    for path, root, manifest in cohorts:
        path.write_text(json.dumps(manifest), encoding="utf-8")
    return audit_intake(cohorts[0][0], cohorts[0][1], cohorts[1][0], cohorts[1][1])


def test_independent_cohorts_and_repeated_subjects_within_cohort_are_valid(cohorts):
    result = run(cohorts)
    assert result["ready"]
    assert result["identity_separation"] == "verified_declared_ids_and_checksums"
    assert result["statistical_sufficiency"] == "not_established"
    for report in result["cohorts"].values():
        assert report["eligible_images"] == 3
        assert report["unique_subjects"] == 2
        assert report["pair_coverage"] == {"genuine": 2, "impostor": 2}


@pytest.mark.parametrize("field", ["subject", "capture", "checksum"])
def test_cross_cohort_reuse_rejected(cohorts, field):
    left = cohorts[0][2]["cases"]
    right = cohorts[1][2]["cases"]
    if field == "subject":
        for case in right:
            for face in case["labels"]["faces"]:
                face["subject"] = face["subject"].replace("evaluation", "calibration")
    elif field == "capture":
        right[0]["labels"]["capture_id"] = left[0]["labels"]["capture_id"]
    else:
        source = cohorts[0][1] / left[0]["path"]
        (cohorts[1][1] / right[0]["path"]).write_bytes(source.read_bytes())
        right[0]["sha256"] = left[0]["sha256"]
    result = run(cohorts)
    assert not result["ready"]
    assert result["identity_separation"] == "failed"


@pytest.mark.parametrize("fault", ["authorization", "bbox", "duplicate", "checksum",
                                   "probe", "media", "genuine", "impostor", "split", "capture"])
def test_invalid_cohort_fails_closed(cohorts, fault):
    manifest = cohorts[0][2]
    cases = manifest["cases"]
    if fault == "authorization":
        del manifest["authorization"]
    elif fault == "bbox":
        cases[0]["labels"]["faces"][0]["bbox"] = [99, 0, 20, 20]
    elif fault == "duplicate":
        cases.append(copy.deepcopy(cases[0]))
        cases[-1]["id"] = "case-copy"
    elif fault == "checksum":
        cases[0]["sha256"] = "0" * 64
    elif fault in ("probe", "media"):
        manifest["cases"] = [c for c in cases if c["labels"]["role"] != fault]
    elif fault in ("genuine", "impostor"):
        for face in cases[-1]["labels"]["faces"]:
            face["subject"] = "other" if fault == "genuine" else "calibrationsubject-0"
        if fault == "impostor":
            manifest["cases"] = [cases[0], cases[-1]]
    elif fault == "split":
        cases[0]["labels"]["split"] = "evaluation"
    else:
        cases[-1]["labels"]["capture_id"] = cases[0]["labels"]["capture_id"]
    result = run(cohorts)
    assert not result["ready"]
    assert not result["cohorts"]["calibration"]["ready"]


def test_missing_inputs_produce_blocked_reports(tmp_path):
    result = audit_intake(tmp_path / "cal.json", tmp_path, tmp_path / "eval.json", tmp_path)
    assert not result["ready"]
    for report in result["cohorts"].values():
        assert report["images"] == 0
        assert report["missing_prerequisites"]
