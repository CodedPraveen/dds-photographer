"""Aggregate readiness for two private, independently prepared cohorts."""

import argparse
import json
from pathlib import Path

from .accuracy_annotations import DEFAULT_MIN_IOU, validate_labelled_cases
from .dataset import DatasetError
from .dataset_readiness import audit_dataset
from .isolation import check_environment


def audit_intake(calibration_manifest, calibration_root, evaluation_manifest, evaluation_root):
    reports, members = {}, []
    for cohort, manifest, root in (
        ("calibration", calibration_manifest, calibration_root),
        ("evaluation", evaluation_manifest, evaluation_root),
    ):
        report, cases = audit_dataset(manifest, root, cohort=cohort)
        report["missing_prerequisites"] = list(report["validation_errors"])
        report["statistical_sufficiency"] = "not_established"
        reports[cohort] = report
        members.extend(cases)
    errors = []
    separation = "not_verified"
    if all(report["ready"] for report in reports.values()):
        try:
            validate_labelled_cases(members)
        except DatasetError as error:
            errors.append(str(error))
            separation = "failed"
        else:
            separation = "verified_declared_ids_and_checksums"
    else:
        errors.append("both cohorts must pass strict readiness")
    return {
        "ready": not errors,
        "identity_separation": separation,
        "validation_errors": errors,
        "missing_prerequisites": errors,
        "statistical_sufficiency": "not_established",
        "annotation_min_iou": DEFAULT_MIN_IOU,
        "cohorts": reports,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("calibration_manifest", type=Path)
    parser.add_argument("calibration_root", type=Path)
    parser.add_argument("evaluation_manifest", type=Path)
    parser.add_argument("evaluation_root", type=Path)
    args = parser.parse_args()
    check_environment(dataset_root=args.calibration_root)
    check_environment(dataset_root=args.evaluation_root)
    report = audit_intake(args.calibration_manifest, args.calibration_root,
                          args.evaluation_manifest, args.evaluation_root)
    print(json.dumps(report, indent=2))
    return 0 if report["ready"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
