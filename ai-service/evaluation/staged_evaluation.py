"""Isolated calibration, unapproved freeze drafting, and approved final assessment."""

import argparse
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path

from .accuracy_gallery import evaluate_split, threshold_point
from .accuracy_annotations import DEFAULT_MIN_IOU, validate_min_iou
from .artifacts import sha256_file
from .dataset import DatasetError, _PSEUDONYMOUS_ID
from .dataset_readiness import audit_dataset
from .engine import FaceProcessingEngine
from .isolation import check_environment
from .reporting import classification, reproducibility


ROOT = Path(__file__).parent
RUNTIME_KEYS = ("python", "platform", "dependencies", "models", "model_manifest_sha256",
                "evaluation_source_sha256", "requirements_lock_sha256")


def read_json(path):
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise DatasetError("unable to read workflow JSON") from error
    if not isinstance(value, dict):
        raise DatasetError("workflow JSON must be an object")
    return value


def digest(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def fingerprint(value):
    if not isinstance(value, str) or len(value) != 64 or any(c not in "0123456789abcdef" for c in value):
        raise DatasetError("expected a lowercase SHA256 fingerprint")
    return value


def configuration(far, ks, iou, conditions):
    validate_min_iou(iou)
    if (not isinstance(far, list) or not far or any(type(x) not in (int, float)
            or not math.isfinite(x) or not 0 <= x <= 1 for x in far)):
        raise DatasetError("finite FAR targets within [0, 1] are required")
    if not isinstance(ks, list) or not ks or any(type(k) is not int or k < 1 for k in ks):
        raise DatasetError("positive retrieval K values are required")
    if not isinstance(conditions, list) or any(not isinstance(tag, str) or not tag.strip() for tag in conditions):
        raise DatasetError("invalid condition configuration")
    return {"far_targets": far, "retrieval_k": ks, "annotation_min_iou": iou,
            "expected_conditions": conditions, "comparison": "score >= threshold",
            "selection": "maximum calibration TAR within empirical FAR; first point on tie"}


def inventory(cases):
    return {
        "subjects": sorted({digest(face.subject) for case in cases for face in case["_annotations"]}),
        "captures": sorted({digest(case["labels"]["capture_id"]) for case in cases}),
        "images": sorted(case["sha256"].lower() for case in cases),
    }


def cohort(manifest, root, split, config):
    # Metadata-only guard runs BEFORE the common loader opens any eligible image.
    raw = read_json(manifest)
    if not isinstance(raw.get("cases"), list) or any(
        not isinstance(case, dict) or case.get("eligible") is True
        and (not isinstance(case.get("labels"), dict) or case["labels"].get("split") != split) for case in raw["cases"]
    ):
        raise DatasetError("cohort manifest contains an unexpected split")
    report, cases = audit_dataset(manifest, root, config["annotation_min_iou"],
                                  config["expected_conditions"], cohort=split)
    if not report["ready"]:
        raise DatasetError("dataset readiness failed")
    return raw, report, cases


def unchanged(manifest, cases, original_hash):
    if sha256_file(manifest) != original_hash or any(
        sha256_file(case["_path"]) != case["sha256"].lower() for case in cases
    ):
        raise DatasetError("workflow inputs changed during the run")


def calibrate(manifest, root, config):
    check_environment(dataset_root=root)
    raw, readiness, cases = cohort(manifest, root, "calibration", config)
    metadata = reproducibility(ROOT, manifest, cases)
    result = evaluate_split(FaceProcessingEngine(ROOT / "models.json", ROOT / "models"), cases,
                            config["far_targets"], config["retrieval_k"],
                            config["annotation_min_iou"], config["expected_conditions"])
    points = result["verification"]["operating_points"]
    if any(point is None for point in points.values()):
        raise DatasetError("calibration lacks scored genuine and impostor coverage")
    unchanged(manifest, cases, readiness["manifest_sha256"])
    readiness["splits"] = {"calibration": readiness["splits"]["calibration"]}
    readiness["image_checksums"] = {"calibration": readiness["image_checksums"]["calibration"]}
    return {"artifact_version": 1, "workflow": "calibration", "configuration": config,
            "dataset_id": raw["dataset_id"], "dataset_type": raw["dataset_type"],
            "manifest_sha256": readiness["manifest_sha256"], "readiness": readiness,
            "reproducibility": metadata, "separation_inventory": inventory(cases),
            "thresholds": {target: point["threshold"] for target, point in points.items()},
            "calibration": result}


def draft_freeze(calibration_report, evaluation_id, evaluation_hash):
    report = read_json(calibration_report)
    if report.get("workflow") != "calibration" or report.get("artifact_version") != 1:
        raise DatasetError("expected calibration report")
    if not isinstance(evaluation_id, str) or not _PSEUDONYMOUS_ID.fullmatch(evaluation_id):
        raise DatasetError("evaluation dataset identity is required")
    return {"artifact_version": 1, "workflow": "threshold_freeze",
            "created_at_utc": datetime.now(timezone.utc).isoformat(),
            "calibration_report_sha256": sha256_file(calibration_report),
            "calibration": {key: report[key] for key in
                            ("dataset_id", "dataset_type", "manifest_sha256", "separation_inventory")},
            "evaluation": {"dataset_id": evaluation_id, "manifest_sha256": fingerprint(evaluation_hash)},
            "configuration": report["configuration"], "thresholds": report["thresholds"],
            "runtime": {key: report["reproducibility"][key] for key in RUNTIME_KEYS},
            "approval": {"status": "unapproved", "approver": None,
                         "approved_at_utc": None, "evidence_reference": None}}


def approved_freeze(path, trusted_hash):
    fingerprint(trusted_hash)
    try:
        actual_hash = sha256_file(path)
    except OSError as error:
        raise DatasetError("freeze artifact is unavailable") from error
    if actual_hash != trusted_hash:
        raise DatasetError("freeze differs from independently approved fingerprint")
    freeze = read_json(path)
    if freeze.get("artifact_version") != 1 or freeze.get("workflow") != "threshold_freeze":
        raise DatasetError("unsupported freeze artifact")
    approval = freeze.get("approval", {})
    if not isinstance(approval, dict):
        raise DatasetError("invalid approval evidence")
    if approval.get("status") != "approved" or any(
        not isinstance(approval.get(key), str) or not approval[key].strip()
        for key in ("approver", "approved_at_utc", "evidence_reference")
    ):
        raise DatasetError("explicit freeze approval and approver evidence are required")
    try:
        created = datetime.fromisoformat(freeze["created_at_utc"])
        approved = datetime.fromisoformat(approval["approved_at_utc"])
        if created.utcoffset() is None or approved.utcoffset() is None or approved < created or approved > datetime.now(timezone.utc):
            raise ValueError
        config = freeze["configuration"]
        if config != configuration(config["far_targets"], config["retrieval_k"],
                                    config["annotation_min_iou"], config["expected_conditions"]):
            raise ValueError
        if set(freeze["thresholds"]) != {str(target) for target in config["far_targets"]}:
            raise ValueError
        for threshold in freeze["thresholds"].values():
            if threshold is not None and (type(threshold) not in (int, float)
                    or not math.isfinite(threshold) or not -1 <= threshold <= 1):
                raise ValueError
        if not isinstance(freeze["runtime"], dict) or set(freeze["runtime"]) != set(RUNTIME_KEYS):
            raise ValueError
        fingerprint(freeze["calibration_report_sha256"])
        for split in ("calibration", "evaluation"):
            fingerprint(freeze[split]["manifest_sha256"])
            if not isinstance(freeze[split]["dataset_id"], str) or not _PSEUDONYMOUS_ID.fullmatch(freeze[split]["dataset_id"]):
                raise ValueError
        for values in freeze["calibration"]["separation_inventory"].values():
            if not isinstance(values, list) or not values:
                raise ValueError
            for value in values:
                fingerprint(value)
        if set(freeze["calibration"]["separation_inventory"]) != {"subjects", "captures", "images"}:
            raise ValueError
    except (KeyError, TypeError, ValueError) as error:
        raise DatasetError("invalid freeze configuration or fingerprints") from error
    return freeze


def evaluate(manifest, root, freeze_path, trusted_hash):
    # Approval is checked before any manifest, image, or model access.
    freeze = approved_freeze(freeze_path, trusted_hash)
    check_environment(dataset_root=root)
    if sha256_file(manifest) != freeze["evaluation"]["manifest_sha256"]:
        raise DatasetError("evaluation manifest fingerprint mismatch")
    metadata = reproducibility(ROOT, manifest, [])
    if any(metadata[key] != freeze["runtime"][key] for key in RUNTIME_KEYS):
        raise DatasetError("model or evaluator runtime/configuration fingerprint mismatch")
    config = freeze["configuration"]
    raw, readiness, cases = cohort(manifest, root, "evaluation", config)
    if raw["dataset_id"] != freeze["evaluation"]["dataset_id"]:
        raise DatasetError("evaluation dataset identity mismatch")
    actual_inventory = inventory(cases)
    for key, values in actual_inventory.items():
        if set(values) & set(freeze["calibration"]["separation_inventory"][key]):
            raise DatasetError("calibration/evaluation separation violation")
    result = evaluate_split(FaceProcessingEngine(ROOT / "models.json", ROOT / "models"), cases,
                            [], config["retrieval_k"], config["annotation_min_iou"], config["expected_conditions"])
    scores = result["verification"]
    frozen_metrics = {target: {"verification": threshold_point(scores["genuine_scores"], scores["impostor_scores"], threshold),
                               "classification": classification(scores["genuine_scores"], scores["impostor_scores"], threshold)}
                      for target, threshold in freeze["thresholds"].items()}
    # Do not release evaluation-derived threshold choices, sweeps or raw scores.
    for key in ("verification", "reference_classification", "reference_retrieval",
                "reference_retrieval_denominators", "uncertainty"):
        result.pop(key, None)
    for condition in result["conditions"].values():
        for key in ("verification", "reference_classification", "uncertainty"):
            condition.pop(key, None)
    unchanged(manifest, cases, readiness["manifest_sha256"])
    if sha256_file(freeze_path) != trusted_hash:
        raise DatasetError("freeze changed during evaluation")
    metadata["eligible_image_sha256"] = actual_inventory["images"]
    return {"workflow": "held_out_evaluation", "freeze_sha256": trusted_hash,
            "manifest_sha256": readiness["manifest_sha256"], "reproducibility": metadata,
            "readiness": readiness, "evaluation": result, "frozen_metrics": frozen_metrics,
            "calibrated_uncertainty": "unsupported", "statistical_sufficiency": "not_established"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    calibration = commands.add_parser("calibrate")
    calibration.add_argument("manifest", type=Path)
    calibration.add_argument("root", type=Path)
    calibration.add_argument("--far", type=float, nargs="+", required=True)
    calibration.add_argument("--k", type=int, nargs="+", default=[1, 5, 10])
    calibration.add_argument("--annotation-min-iou", type=float, default=DEFAULT_MIN_IOU)
    calibration.add_argument("--expected-condition", action="append", default=[])
    draft = commands.add_parser("draft-freeze")
    draft.add_argument("calibration_report", type=Path)
    draft.add_argument("--evaluation-id", required=True)
    draft.add_argument("--evaluation-manifest-sha256", required=True)
    final = commands.add_parser("evaluate")
    final.add_argument("manifest", type=Path)
    final.add_argument("root", type=Path)
    final.add_argument("--freeze", type=Path, required=True)
    final.add_argument("--approved-freeze-sha256", required=True)
    args = parser.parse_args()
    if args.command == "calibrate":
        output = calibrate(args.manifest, args.root, configuration(args.far, args.k, args.annotation_min_iou, args.expected_condition))
    elif args.command == "draft-freeze":
        output = draft_freeze(args.calibration_report, args.evaluation_id, args.evaluation_manifest_sha256)
    else:
        output = evaluate(args.manifest, args.root, args.freeze, args.approved_freeze_sha256)
    print(json.dumps(output, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
