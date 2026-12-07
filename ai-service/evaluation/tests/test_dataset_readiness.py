import hashlib
import json

import cv2
import numpy as np
import pytest

from evaluation import accuracy_gallery, dataset_readiness
from evaluation.dataset import DatasetError
from evaluation.dataset_readiness import audit_dataset, prepare_manifest


def write_image(path, level):
    assert cv2.imwrite(str(path), np.full((64, 100, 3), level, dtype=np.uint8))


def write_manifest(root, manifest):
    path = root / "manifest.json"
    path.write_text(json.dumps(manifest), encoding="utf-8")
    return path


@pytest.fixture
def prepared(tmp_path):
    for index in range(3):
        write_image(tmp_path / f"source-{index}.png", index)
    return prepare_manifest(tmp_path, "test-dataset", "synthetic", authorized=True)


@pytest.fixture
def annotated(prepared):
    for index, case in enumerate(prepared["cases"]):
        probe = index < 2
        case.update(eligible=True, expected_face_count=1 if probe else 2)
        del case["exclusion"]
        case["labels"] = {
            "split": "evaluation", "role": "probe" if probe else "media",
            "gallery_id": "synthetic-a", "media_id": None if probe else "synthetic-media",
            "capture_id": f"manual-capture-{index}", "annotations_verified": True,
            "conditions": ["frontal"] if probe else ["composite"],
            "faces": ([{"subject": f"subject-{index}", "bbox": [2, 3, 15, 20]}] if probe else [
                {"subject": "subject-0", "bbox": [3, 3, 15, 20]},
                {"subject": "subject-1", "bbox": [50, 3, 15, 20]},
            ]),
        }
    return prepared


def test_prepare_requires_authorization_before_access(tmp_path):
    with pytest.raises(DatasetError, match="explicit authorization"):
        prepare_manifest(tmp_path / "missing", "test", "authorized_non_production", authorized=False)


def test_template_records_dimensions_and_checksums_without_assigning_labels(tmp_path, prepared):
    first = prepared["cases"][0]
    assert first["id"] == "case-0001"
    assert first["image_size"] == [100, 64]
    assert first["sha256"] == hashlib.sha256((tmp_path / "source-0.png").read_bytes()).hexdigest()
    assert first["labels"]["faces"] == [] and first["labels"]["capture_id"] is None
    assert first["labels"]["role"] is None and first["labels"]["annotations_verified"] is False
    assert prepare_manifest(tmp_path, "test-dataset", "synthetic", authorized=True) == prepared
    report, cases = audit_dataset(write_manifest(tmp_path, prepared), tmp_path)
    assert not report["ready"] and cases == []
    assert report["excluded_images"] == 3 and report["exclusion_reasons"] == {"ineligible": 3}


def test_readiness_counts_and_fingerprints_without_identity_fields(tmp_path, annotated):
    manifest = write_manifest(tmp_path, annotated)
    report, cases = audit_dataset(manifest, tmp_path, .6, ["frontal", "low-light"])
    assert report["ready"] and len(cases) == 3
    assert report["images"] == report["declared_capture_ids"] == 3
    assert report["unique_subjects"] == report["probe_count"] == 2
    assert report["gallery_media_count"] == 1 and report["annotated_faces"] == 4
    assert report["faces_per_media"] == {2: 1}
    assert report["pair_coverage"] == {"genuine": 2, "impostor": 2}
    assert report["splits"]["calibration"]["images"] == 0
    assert report["splits"]["evaluation"]["images"] == 3
    assert report["conditions"] == {"composite": 1, "frontal": 2}
    assert report["missing_expected_conditions"] == ["low-light"]
    assert report["manifest_sha256"] == hashlib.sha256(manifest.read_bytes()).hexdigest()
    assert report["image_checksums"]["evaluation"] == sorted(case["sha256"] for case in annotated["cases"])
    assert report["annotation_min_iou"] == .6
    assert report["models"]["sface"] == {"id": "sface", "version": "2021dec"}
    assert report["tool_version"]
    serialized = json.dumps(report)
    assert not any(term in serialized for term in ("manual-capture", "source-", "subject-0", "synthetic-media"))


@pytest.mark.parametrize(("change", "error"), [
    ("capture", "capture provenance is required"),
    ("review", "manual face annotation verification is required"),
    ("duplicate", "duplicate image checksum"),
    ("size", "image dimensions differ from the manifest"),
    ("outside", "face annotation is outside the image"),
    ("overlap", "annotation boxes overlap at or above the matching tolerance"),
    ("count", "explicit face annotations must match expected_face_count"),
    ("unauthorized", "dataset is not explicitly authorized non-production data"),
])
def test_readiness_rejects_bad_inventory(tmp_path, annotated, change, error):
    first, second, media = annotated["cases"]
    if change == "capture":
        first["labels"]["capture_id"] = None
    elif change == "review":
        first["labels"]["annotations_verified"] = False
    elif change == "duplicate":
        second["path"], second["sha256"] = first["path"], first["sha256"]
    elif change == "size":
        media["image_size"] = [64, 100]
    elif change == "outside":
        media["labels"]["faces"][1]["bbox"] = [99, 3, 15, 20]
    elif change == "overlap":
        media["labels"]["faces"][1]["bbox"] = [5, 3, 15, 20]
    elif change == "count":
        media["expected_face_count"] = 1
    else:
        annotated["authorization"] = "pending"
    report, cases = audit_dataset(write_manifest(tmp_path, annotated), tmp_path)
    assert not report["ready"] and cases == []
    assert error in report["validation_errors"]


def test_readiness_iou_is_configurable_and_does_not_construct_model(tmp_path, annotated, monkeypatch):
    annotated["cases"][2]["labels"]["faces"][1]["bbox"] = [8, 3, 15, 20]  # Exactly 0.5 IoU.
    manifest = write_manifest(tmp_path, annotated)
    assert audit_dataset(manifest, tmp_path, .55)[0]["ready"]
    report, _ = audit_dataset(manifest, tmp_path, .5)
    assert not report["ready"]
    monkeypatch.setattr(accuracy_gallery, "check_environment", lambda **_: None)
    monkeypatch.setattr(accuracy_gallery, "FaceProcessingEngine", lambda *_: pytest.fail("model constructed"))
    monkeypatch.setattr("sys.argv", [
        "accuracy_gallery", str(manifest), str(tmp_path), "--far", "0", "--annotation-min-iou", ".5",
    ])
    with pytest.raises(DatasetError, match="dataset readiness failed"):
        accuracy_gallery.main()


def test_check_cli_emits_report_with_nonzero_status_for_draft(tmp_path, prepared, monkeypatch, capsys):
    manifest = write_manifest(tmp_path, prepared)
    monkeypatch.setattr(dataset_readiness, "check_environment", lambda **_: None)
    monkeypatch.setattr("sys.argv", ["dataset_readiness", "check", str(manifest), str(tmp_path)])
    assert dataset_readiness.main() == 1
    assert not json.loads(capsys.readouterr().out)["ready"]
