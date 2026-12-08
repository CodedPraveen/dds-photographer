"""Prepare an authorized manifest and audit dataset metadata without running models."""

import argparse
import json
from collections import Counter
from itertools import combinations
from pathlib import Path

from .accuracy_annotations import (
    DEFAULT_MIN_IOU, box_iou, pair_coverage, parse_face_annotations,
    validate_labelled_cases, validate_min_iou,
)
from .artifacts import load_manifest, sha256_file
from .dataset import DatasetError, _dataset_file, _PSEUDONYMOUS_ID, load_dataset
from .images import MAX_IMAGE_BYTES, ImageError, load_png
from .isolation import IsolationError, check_environment


TOOL_VERSION = "1.0"
MODEL_MANIFEST = Path(__file__).with_name("models.json")
SPLITS = ("calibration", "evaluation")
OTHER_IMAGE_TYPES = {".jpg", ".jpeg", ".webp", ".gif", ".tif", ".tiff", ".bmp", ".heic", ".avif"}


def _size(path):
    try:
        height, width = load_png(path).shape[:2]
    except ImageError:
        raise DatasetError("invalid, corrupt or oversized PNG") from None
    return [width, height]


def prepare_manifest(root, dataset_id, dataset_type, *, authorized):
    if authorized is not True or dataset_type not in ("synthetic", "authorized_non_production"):
        raise DatasetError("explicit authorization of evaluation images is required")
    if not _PSEUDONYMOUS_ID.fullmatch(dataset_id):
        raise DatasetError("a pseudonymous dataset ID is required")
    root = root.resolve(strict=True)
    if not root.is_dir():
        raise DatasetError("an image directory is required")
    paths = []
    for directory, subdirectories, files in root.walk(on_error=_walk_error):
        subdirectories[:] = [
            name for name in subdirectories
            if not (directory / name).is_symlink() and not (directory / name).is_junction()
        ]
        for name in files:
            path = directory / name
            kind = path.suffix.lower()
            if kind in OTHER_IMAGE_TYPES:
                raise DatasetError("evaluation inputs must be supported PNG images")
            if kind == ".png":
                paths.append(path.relative_to(root))
    if not paths:
        raise DatasetError("no PNG images found")

    cases = []
    for index, relative in enumerate(sorted(paths, key=lambda path: path.as_posix()), 1):
        case_id = f"case-{index:04d}"
        path = _dataset_file(root, relative, case_id, MAX_IMAGE_BYTES)
        cases.append({
            "id": case_id, "path": relative.as_posix(), "sha256": sha256_file(path),
            "image_size": _size(path), "eligible": False, "exclusion": "ineligible",
            "labels": {"split": None, "role": None, "gallery_id": None, "media_id": None,
                       "capture_id": None, "annotations_verified": False, "conditions": [], "faces": []},
        })
    return {"dataset_id": dataset_id, "dataset_type": dataset_type, "authorization": "authorized", "cases": cases}


def _walk_error(_):
    raise DatasetError("unable to read the image directory")


def _image_errors(case, annotations, min_iou):
    width, height = _size(case["_path"])
    declared_size = case.get("image_size")
    if declared_size is not None and (
        not isinstance(declared_size, list) or any(type(value) is not int for value in declared_size)
        or declared_size != [width, height]
    ):
        yield "image dimensions differ from the manifest"
    if any(x + w > width or y + h > height for x, y, w, h in (face.bbox for face in annotations)):
        yield "face annotation is outside the image"
    if any(box_iou(a.bbox, b.bbox) >= min_iou for a, b in combinations(annotations, 2)):
        yield "annotation boxes overlap at or above the matching tolerance"


def _public_error(error):
    # The common loader may append a case ID to an error. Reports omit IDs.
    return str(error).split(": ", 1)[0].split(" for ", 1)[0]


def _summarize(entries, parsed, expected_conditions):
    eligible = [case for case in entries if case["eligible"]]
    labels = [case.get("labels", {}) for case in eligible]
    excluded = Counter(case["exclusion"] for case in entries if not case["eligible"])
    usable = [
        case for case in parsed
        if case["labels"].get("split") in SPLITS and isinstance(case["labels"].get("gallery_id"), str)
        and (case["labels"].get("role") == "media"
             or (case["labels"].get("role") == "probe" and len(case["_annotations"]) == 1))
    ]
    by_split = {split: [case for case in usable if case["labels"]["split"] == split] for split in SPLITS}
    coverage = {split: pair_coverage(cases) for split, cases in by_split.items()}
    conditions = Counter(
        condition for item in labels if isinstance(item.get("conditions"), list)
        for condition in {value for value in item["conditions"] if isinstance(value, str) and value.strip()}
    )
    def counts(cases):
        return {
            "images": len(cases),
            "unique_subjects": len({face.subject for case in cases for face in case["_annotations"]}),
            "declared_capture_ids": len({
                capture for case in cases if isinstance(capture := case["labels"].get("capture_id"), str)
                and capture.strip()
            }),
            "annotated_faces": sum(len(case["_annotations"]) for case in cases),
        }
    return {
        **counts(parsed),
        "images": len(entries), "eligible_images": len(eligible),
        "probe_count": sum(item.get("role") == "probe" for item in labels),
        "gallery_media_count": sum(item.get("role") == "media" for item in labels),
        "faces_per_media": dict(sorted(Counter(
            len(case["_annotations"]) for case in parsed if case["labels"].get("role") == "media"
        ).items())),
        "pair_coverage": {kind: sum(count[kind] for count in coverage.values())
                          for kind in ("genuine", "impostor")},
        "splits": {split: {**counts(cases), "pair_coverage": coverage[split]}
                   for split, cases in by_split.items()},
        "conditions": dict(sorted(conditions.items())),
        "missing_expected_conditions": sorted(set(expected_conditions) - conditions.keys()),
        "excluded_images": sum(excluded.values()), "exclusion_reasons": dict(sorted(excluded.items())),
    }


def audit_dataset(manifest, root, min_iou=DEFAULT_MIN_IOU, expected_conditions=(), *, cohort=None):
    validate_min_iou(min_iou)
    if cohort is not None and cohort not in SPLITS:
        raise ValueError("invalid cohort")
    errors = Counter()
    digest, entries, parsed, validated = None, [], [], []
    try:
        digest = sha256_file(manifest)
        entries = load_dataset(manifest, root)
    except OSError:
        errors["unable to read or fingerprint the dataset"] += 1
    except DatasetError as error:
        errors[_public_error(error)] += 1
    else:
        try:
            validated = validate_labelled_cases(entries, required_split=cohort or "evaluation")
            if cohort and any(case["labels"]["split"] != cohort for case in validated):
                raise DatasetError("manifest contains another cohort")
        except DatasetError as error:
            errors[_public_error(error)] += 1
        for case in entries:
            if not case["eligible"]:
                continue
            try:
                annotations = parse_face_annotations(case.get("labels", {}).get("faces"), case["expected_face_count"])
                parsed.append({**case, "_annotations": annotations})
                errors.update(_image_errors(case, annotations, min_iou))
            except DatasetError as error:
                errors[_public_error(error)] += 1
    summary = _summarize(entries, parsed, expected_conditions)
    notes = []
    if not summary["splits"]["calibration"]["images"]:
        notes.append("No calibration cohort is declared.")
    if not summary["conditions"]:
        notes.append("No image conditions are declared.")
    for split, data in summary["splits"].items():
        if data["images"] and (data["unique_subjects"] < 2 or not all(data["pair_coverage"].values())):
            notes.append(f"{split} lacks a multi-identity cohort with both pair classes.")
    models = load_manifest(MODEL_MANIFEST)
    report = {
        "ready": not errors, "validation_errors": dict(sorted(errors.items())), "notes": notes,
        "tool_version": TOOL_VERSION, "manifest_sha256": digest, "annotation_min_iou": min_iou,
        "models": {key: {"id": models[key].id, "version": models[key].version} for key in ("yunet", "sface")},
        "image_checksums": {
            split: sorted(case["sha256"].lower() for case in entries if case["eligible"]
                          and case.get("labels", {}).get("split") == split)
            for split in SPLITS
        },
        "unassigned_image_checksums": sorted(
            case["sha256"].lower() for case in entries if case["eligible"]
            and case.get("labels", {}).get("split") not in SPLITS
        ),
        **summary,
    }
    return report, validated if not errors else []


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    prepare = commands.add_parser("prepare", help="emit a blank, checksummed manifest")
    prepare.add_argument("dataset_root", type=Path)
    prepare.add_argument("--dataset-id", required=True)
    prepare.add_argument("--dataset-type", choices=("synthetic", "authorized_non_production"), required=True)
    prepare.add_argument("--authorized", action="store_true", required=True)
    check = commands.add_parser("check", help="emit an aggregate pre-model readiness report")
    check.add_argument("manifest", type=Path)
    check.add_argument("dataset_root", type=Path)
    check.add_argument("--annotation-min-iou", type=float, default=DEFAULT_MIN_IOU)
    check.add_argument("--expected-condition", action="append", default=[])
    args = parser.parse_args()
    try:
        check_environment(dataset_root=args.dataset_root)
        if args.command == "prepare":
            output = prepare_manifest(args.dataset_root, args.dataset_id, args.dataset_type, authorized=args.authorized)
            print(json.dumps(output, indent=2))
            return 0
        report, _ = audit_dataset(args.manifest, args.dataset_root, args.annotation_min_iou, args.expected_condition)
        print(json.dumps(report, indent=2))
        return 0 if report["ready"] else 1
    except (DatasetError, IsolationError, OSError, ValueError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    raise SystemExit(main())
