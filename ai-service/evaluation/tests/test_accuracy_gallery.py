import hashlib
import json

import cv2
import numpy as np
import pytest

from evaluation import accuracy_annotations
from evaluation.accuracy_annotations import AnnotationMismatch, FaceAnnotation, associate_faces, labelled_cases
from evaluation.accuracy_gallery import apply_calibration, evaluate_split, quality_categories, retrieval, verification
from evaluation.dataset import DatasetError
from evaluation.engine import ProcessingCode, ScanResult, ScannedFace


LEFT = (12, 17, 27, 30)
RIGHT = (63, 15, 27, 30)
IDENTITY_A, IDENTITY_B = np.eye(2, 128, dtype=np.float32)
WEAK_A = .3 * IDENTITY_A + np.sqrt(.91) * IDENTITY_B


def case_entry(name, role, labels, *, split="evaluation", capture=None, digest=None):
    return {
        "id": name, "eligible": True, "expected_face_count": len(labels), "sha256": digest or name,
        "labels": {
            "split": split, "role": role, "gallery_id": "synthetic-scope",
            "media_id": f"synthetic-{name}", "capture_id": capture or name,
            "annotations_verified": True,
            "faces": [{"subject": subject, "bbox": list(box)} for subject, box in labels],
        },
    }


def detection(index, bbox, embedding):
    code = ProcessingCode.OK if embedding is not None else ProcessingCode.EMBEDDING_FAILED
    return ScannedFace(index, code, bbox, 0, embedding)


def scan(*faces):
    code = ProcessingCode.OK if any(face.embedding is not None for face in faces) else ProcessingCode.EMBEDDING_FAILED
    return ScanResult(code, len(faces), 0, faces)


def test_verification_known_overlap_ties_and_far_operating_points():
    result = verification([.9, .5], [.5, .1], [0, .5])
    assert result["auc"] == .875
    assert result["reference"]["far"] == .5
    assert result["reference"]["frr"] == 0
    assert result["operating_points"]["0"]["tar"] == .5
    assert result["operating_points"]["0.5"]["tar"] == 1
    assert verification([.9], [], [0])["auc"] is None


def test_quality_categories_are_deterministic():
    image = np.zeros((320, 480, 3), dtype=np.uint8)
    assert quality_categories(image, [FaceAnnotation("a", (10, 10, 20, 20))]) == {
        "resolution": "low", "brightness": "dark", "contrast": "low",
        "blur": "low_texture", "face_size": "small",
    }


def test_retrieval_counts_misses_unenrolled_and_duplicates_in_denominator():
    result = retrieval([(["a", "c"], {"a", "b"}), ([], {"a"}), (["c"], set())], [1, 2])
    assert result["rank_1"] == .5
    assert result["top_k_identification_accuracy"] == {"1": .5, "2": .5}
    assert result["macro_recall_at_k"] == {"1": .25, "2": .25}
    assert result["unenrolled_with_matches"] == 1
    assert retrieval([], [1])["rank_1"] is None


@pytest.mark.parametrize(("subjects", "digests", "error"), [
    (("same", "same"), ("a", "b"), "subject identity crosses splits"),
    (("a", "b"), ("same", "same"), "image checksum crosses splits"),
])
def test_labelled_cases_reject_cross_split_leakage(monkeypatch, subjects, digests, error):
    cases = [
        case_entry(split, "probe", [(subject, LEFT)], split=split, digest=digest)
        for split, subject, digest in zip(("calibration", "evaluation"), subjects, digests, strict=True)
    ]
    monkeypatch.setattr(accuracy_annotations, "load_dataset", lambda *_, **__: cases)
    with pytest.raises(DatasetError, match=error):
        labelled_cases(None, None)


@pytest.mark.parametrize(("mutation", "error"), [
    ("capture", "capture shared by probe and gallery"),
    ("capture_split", "capture crosses splits"),
    ("checksum", "image checksum shared by probe and gallery"),
    ("media", "duplicate scoped media ID"),
    ("missing", "match expected_face_count"),
    ("old_format", "invalid evaluation labels"),
    ("invalid_box", "finite pixel box"),
    ("duplicate_box", "duplicate annotation box"),
    ("one_identity", "requires multiple identities"),
    ("no_genuine", "genuine and impostor pair coverage"),
])
def test_dataset_quality_rejects_invalid_cases(monkeypatch, mutation, error):
    probe = case_entry("probe", "probe", [("a", LEFT)])
    media = case_entry("group", "media", [("a", LEFT), ("b", RIGHT)])
    cases = [probe, media]
    if mutation == "capture":
        media["labels"]["capture_id"] = probe["labels"]["capture_id"]
    elif mutation == "capture_split":
        cases.append(case_entry("cal", "probe", [("c", LEFT)], split="calibration", capture="probe"))
    elif mutation == "checksum":
        media["sha256"] = probe["sha256"]
    elif mutation == "media":
        cases.append(case_entry("group", "media", [("a", LEFT)]))
    elif mutation == "missing":
        media["labels"]["faces"].pop()
    elif mutation == "old_format":
        media["labels"]["subjects"] = ["a", "b"]
    elif mutation == "invalid_box":
        media["labels"]["faces"][0]["bbox"] = [1, 2, float("nan"), 5]
    elif mutation == "duplicate_box":
        media["labels"]["faces"][0]["bbox"] = list(RIGHT)
    elif mutation == "one_identity":
        media["labels"]["faces"][1]["subject"] = "a"
    else:
        media["labels"]["faces"][0]["subject"] = "b"
    monkeypatch.setattr(accuracy_annotations, "load_dataset", lambda *_, **__: cases)
    with pytest.raises(DatasetError, match=error):
        labelled_cases(None, None)


@pytest.mark.parametrize(("annotations", "detections", "error"), [
    ([LEFT, RIGHT], [LEFT], "face_count_mismatch"),
    ([LEFT, RIGHT], [LEFT, (80, 50, 20, 20)], "missing_match"),
    ([LEFT, RIGHT], [LEFT, (13, 17, 27, 30)], "ambiguous_match"),
    ([LEFT, (13, 17, 27, 30)], [LEFT, RIGHT], "ambiguous_match"),
])
def test_association_rejects_stale_or_ambiguous_boxes(annotations, detections, error):
    faces = [detection(i, box, IDENTITY_A) for i, box in enumerate(detections)]
    with pytest.raises(AnnotationMismatch, match=error):
        associate_faces([FaceAnnotation(str(i), box) for i, box in enumerate(annotations)], scan(*faces), .55)


def test_association_iou_boundary_and_duplicate_detector_identity():
    box = (0, 0, 12, 10)
    annotation = FaceAnnotation("a", box)
    shifted = detection(0, (4, 0, 12, 10), IDENTITY_A)
    assert associate_faces([annotation], scan(shifted), .5) == (("a", shifted),)
    with pytest.raises(AnnotationMismatch, match="missing_match"):
        associate_faces([annotation], scan(shifted), .51)
    with pytest.raises(AnnotationMismatch, match="duplicate_detection"):
        associate_faces([annotation, FaceAnnotation("b", RIGHT)],
                        scan(shifted, detection(0, RIGHT, IDENTITY_B)), .5)


def test_calibration_applies_fixed_threshold_to_separate_scores():
    calibration = verification([.8, .6], [.5, .4], [0])
    held_out = verification([.7, .55], [.65, .1], [0])
    assert calibration["operating_points"]["0"]["threshold"] == .6
    assert apply_calibration(calibration, held_out) == {
        "0": {"threshold": .6, "far": .5, "tar": .5, "frr": .5},
    }


@pytest.fixture
def synthetic_cases(tmp_path):
    """Render distinct icons and supply deterministic model responses for metric tests."""
    specs = [
        ("pa", "probe", [("a", LEFT)], scan(detection(0, LEFT, IDENTITY_A))),
        ("pb", "probe", [("b", LEFT)], scan(detection(0, LEFT, IDENTITY_B))),
        ("group", "media", [("a", LEFT), ("b", RIGHT)],
         scan(detection(0, RIGHT, IDENTITY_B), detection(1, LEFT, IDENTITY_A))),
        ("dim", "media", [("a", LEFT)], scan(detection(0, LEFT, WEAK_A))),
        ("detfailure", "media", [("a", LEFT)], ScanResult(ProcessingCode.DETECTION_FAILED)),
        ("stale", "media", [("a", LEFT)], scan(detection(0, RIGHT, IDENTITY_A))),
        ("embfailure", "media", [("b", LEFT)], scan(detection(0, LEFT, None))),
    ]
    cases, responses = [], {}
    for index, (name, role, annotations, result) in enumerate(specs):
        pixels = np.full((64, 104, 3), 30 + 10 * index, dtype=np.uint8)
        for subject, (x, y, w, h) in annotations:
            center = (x + w // 2, y + h // 2)
            cv2.ellipse(pixels, center, (w // 2, h // 2), 0, 0, 360, (75, 160, 220), -1)
            for offset in (-5, 5):
                cv2.circle(pixels, (center[0] + offset, center[1] - 3), 2, (0, 0, 0), -1)
            if subject == "a":
                cv2.line(pixels, (center[0] - 4, center[1] + 5), (center[0] + 4, center[1] + 5), (0, 0, 0), 1)
            else:
                cv2.circle(pixels, (center[0], center[1] + 5), 3, (0, 0, 0), 1)
        ok, png = cv2.imencode(".png", pixels)
        assert ok
        data = png.tobytes()
        path = tmp_path / (name + ".png")
        path.write_bytes(data)
        case = case_entry(name, role, annotations, digest=hashlib.sha256(data).hexdigest())
        case["path"] = path.name
        case["labels"]["conditions"] = ["dim" if name == "dim" else "baseline"]
        cases.append(case)
        responses[data] = result
    manifest = tmp_path / "manifest.json"
    manifest.write_text(json.dumps({
        "dataset_id": "metric-fixture", "authorization": "authorized", "dataset_type": "synthetic", "cases": cases,
    }), encoding="utf-8")

    class FixtureEngine:
        def scan(self, item):
            assert item.authorized_non_production is True
            return responses[item.data]

    return FixtureEngine(), labelled_cases(manifest, tmp_path)


def test_multisubject_fixture_scores_verified_matches_and_counts_failures(synthetic_cases):
    engine, cases = synthetic_cases
    result = evaluate_split(engine, cases, [0], [1, 5])
    assert result["subject_count"] == 2
    assert result["capture_count"] == 7
    assert result["scan_counts"]["media:annotation_face_count_mismatch"] == 1
    assert result["scan_counts"]["media:annotation_missing_match"] == 1
    assert result["scan_counts"]["media:face_embedding_failed"] == 1
    metrics = result["verification"]
    assert metrics["genuine_scores"] == pytest.approx([.3, 1, 1])
    assert metrics["impostor_scores"] == pytest.approx([0, 0, np.sqrt(.91)])
    assert metrics["auc"] == pytest.approx(8 / 9)
    assert metrics["reference"]["far"] == pytest.approx(1 / 3)
    assert metrics["reference"]["frr"] == pytest.approx(1 / 3)
    assert result["retrieval"]["rank_1"] == 1
    assert result["retrieval"]["macro_recall_at_k"] == {"1": .375, "5": .5}
    assert result["reference_retrieval"]["correct_media"] == 2
    assert result["reference_retrieval"]["incorrect_media"] == 1
    assert result["reference_retrieval"]["missed_media"] == 4


@pytest.mark.parametrize("smoke", [False, True])
def test_report_records_provenance_and_blocks_smoke_calibration(tmp_path, monkeypatch, capsys, smoke):
    from evaluation import accuracy_gallery as runner
    manifest = tmp_path / "manifest.json"
    manifest.write_text('{"dataset_type": "synthetic"}')
    monkeypatch.setattr(runner, "check_environment", lambda **_: None)
    monkeypatch.setattr(runner, "audit_dataset", lambda *_: ({"ready": True}, []))
    monkeypatch.setattr(runner, "labelled_cases", lambda *_, **__: [])
    monkeypatch.setattr(runner, "load_dataset", lambda *_: [])
    class Engine:
        recognition_model = ("sface", "2021dec")
    monkeypatch.setattr(runner, "FaceProcessingEngine", lambda *_: Engine())
    values = verification([.8], [.2], [0])
    monkeypatch.setattr(runner, "evaluate_split", lambda *_: {"verification": values})
    monkeypatch.setattr("sys.argv", ["accuracy_gallery", str(manifest), str(tmp_path), "--far", "0"]
                        + (["--smoke"] if smoke else []))
    runner.main()
    report = json.loads(capsys.readouterr().out)
    assert report["manifest_sha256"] == hashlib.sha256(manifest.read_bytes()).hexdigest()
    assert report["configuration"]["far_targets"] == [0]
    assert report["readiness"] == (None if smoke else {"ready": True})
    assert bool(report["calibrated_thresholds_on_evaluation"]) is not smoke
