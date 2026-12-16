"""Offline, aggregate-only accuracy evaluation for labelled fixtures."""

import argparse
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

import cv2
import numpy as np

from .accuracy_annotations import (
    DEFAULT_MIN_IOU, AnnotationMismatch, associate_faces, labelled_cases, pair_coverage, validate_min_iou,
)
from .artifacts import sha256_file
from .dataset import DatasetError, load_dataset
from .dataset_readiness import audit_dataset
from .engine import EvaluationImage, FaceProcessingEngine, ProcessingCode
from .gallery import EVALUATION_REFERENCE_THRESHOLD
from .isolation import check_environment
from .sface import SFaceAdapter
from .uncertainty import cluster_intervals
from .reporting import classification, pair_accounting, reproducibility, retrieval_denominators


def quality_categories(image, annotations):
    """Return deterministic, metadata-only quality buckets for an evaluation image."""
    pixels = np.asarray(image.data if hasattr(image, "data") else image)
    height, width = pixels.shape[:2]
    gray = pixels.mean(axis=2)
    face_area = max((face.bbox[2] * face.bbox[3] for face in annotations), default=0)
    image_area = max(1, width * height)
    return {
        "resolution": "low" if max(width, height) < 640 else "standard",
        "brightness": "dark" if float(gray.mean()) < 64 else "bright" if float(gray.mean()) > 192 else "normal",
        "contrast": "low" if float(gray.std()) < 24 else "normal",
        "blur": "low_texture" if float(np.var(np.diff(gray, axis=0))) < 80 else "textured",
        "face_size": "small" if face_area / image_area < 0.01 else "large",
    }


def threshold_point(genuine, impostor, threshold):
    accepted = [sum(threshold is not None and score >= threshold for score in group)
                for group in (genuine, impostor)]
    tar = accepted[0] / len(genuine) if genuine else None
    far = accepted[1] / len(impostor) if impostor else None
    return {"threshold": threshold, "far": far, "tar": tar, "frr": 1 - tar if tar is not None else None}


def verification(genuine, impostor, far_targets):
    counts = Counter(genuine), Counter(impostor)
    accepted_genuine = accepted_impostor = 0
    roc = [{"threshold": None, "far": 0.0, "tar": 0.0, "frr": 1.0}] if genuine and impostor else []
    if roc:
        for threshold in sorted(set(genuine) | set(impostor), reverse=True):
            accepted_genuine += counts[0][threshold]
            accepted_impostor += counts[1][threshold]
            tar = accepted_genuine / len(genuine)
            roc.append({"threshold": threshold, "far": accepted_impostor / len(impostor),
                        "tar": tar, "frr": 1 - tar})
    auc = sum((b["far"] - a["far"]) * (b["tar"] + a["tar"]) / 2
              for a, b in zip(roc, roc[1:])) if roc else None
    operating = {
        str(target): max((p for p in roc if p["far"] <= target), key=lambda p: p["tar"], default=None)
        for target in far_targets
    }
    return {"genuine_scores": sorted(genuine), "impostor_scores": sorted(impostor),
            "reference": threshold_point(genuine, impostor, EVALUATION_REFERENCE_THRESHOLD),
            "threshold_sweep": [threshold_point(genuine, impostor, threshold) for threshold in
                                (0.0, EVALUATION_REFERENCE_THRESHOLD, .5, .75, .9, .98, 1.0)],
            "auc": auc, "roc": roc,
            "operating_points": operating}


def retrieval(results, ks):
    enrolled = [(ranking, truth) for ranking, truth in results if truth]
    n = len(enrolled)
    top_k = {
        str(k): sum(bool(set(ranking[:k]) & truth) for ranking, truth in enrolled) / n if n else None
        for k in ks
    }
    return {
        "enrolled_queries": n,
        "unenrolled_queries": len(results) - n,
        "unenrolled_with_matches": sum(bool(ranking) for ranking, truth in results if not truth),
        "rank_1": sum(bool(ranking and ranking[0] in truth) for ranking, truth in enrolled) / n if n else None,
        "top_k_identification_accuracy": top_k,
        "macro_recall_at_k": {
            str(k): sum(len(set(ranking[:k]) & truth) / len(truth) for ranking, truth in enrolled) / n
            if n else None for k in ks
        },
    }


def apply_calibration(calibration, held_out):
    return {
        target: threshold_point(held_out["genuine_scores"], held_out["impostor_scores"], point["threshold"])
        for target, point in calibration["operating_points"].items() if point is not None
    }


def evaluate_split(engine, cases, far_targets, ks, min_iou=DEFAULT_MIN_IOU, expected_conditions=()):
    failures = Counter()
    condition_samples = defaultdict(Counter)
    condition_pairs = defaultdict(lambda: {"genuine": [], "impostor": [], "potential": Counter()})
    missing_conditions = Counter()
    media, probes, scans = [], [], Counter()
    condition_counts = {"probe": Counter(), "media": Counter()}
    quality_outcomes = defaultdict(Counter)
    for case in cases:
        labels = case["labels"]
        role = labels["role"]
        annotations = case["_annotations"]
        image = EvaluationImage(case["_path"].read_bytes(), True)
        prepared_for_quality = cv2.imdecode(np.frombuffer(image.data, dtype=np.uint8), cv2.IMREAD_COLOR)
        if prepared_for_quality is not None:
            for category, bucket in quality_categories(prepared_for_quality, annotations).items():
                quality_outcomes[(category, bucket)]["images"] += 1
        scan = engine.scan(image)
        condition_counts[role].update(set(labels.get("conditions", [])))
        code = ProcessingCode.MULTIPLE_FACES if role == "probe" and (scan.face_count or 0) > 1 else scan.code
        scans[f"{role}:{code}"] += 1
        for face in scan.faces:
            scans[f"{role}:face_{face.code}"] += 1
        reason = None
        try:
            matched = associate_faces(annotations, scan, min_iou)
            scans[f"{role}:annotations_verified"] += 1
        except AnnotationMismatch as error:
            matched = ()
            reason = f"annotation_{error}"
            scans[f"{role}:annotation_{error}"] += 1
        if scan.code not in (ProcessingCode.OK, ProcessingCode.NO_FACE):
            reason = str(scan.code)
        elif any(face.embedding is None for _, face in matched):
            reason = "embedding_failed"
        if reason:
            failures[reason] += 1
            if prepared_for_quality is not None:
                for category, bucket in quality_categories(prepared_for_quality, annotations).items():
                    quality_outcomes[(category, bucket)]["failed"] += 1
        tags = set(labels.get("conditions", []))
        if not tags:
            missing_conditions[role] += 1
        for tag in tags:
            condition_samples[(role, tag)]["processed"] += 1
            condition_samples[(role, tag)]["failed"] += bool(reason)
        if role == "probe":
            probes.append((labels["gallery_id"], annotations[0].subject, matched[0][1].embedding if matched else None, tags))
        else:
            media.append(({**labels, "faces_annotations": annotations}, {face.subject for face in annotations}, matched))

    uncertainty_records = []
    genuine, impostor, ranked, thresholded = [], [], [], []
    for gallery, subject, embedding, tags in probes:
        truth, scores = set(), {}
        query_genuine, query_impostor = [], []
        for item, subjects, faces in media:
            if item["gallery_id"] != gallery:
                continue
            media_id = item["media_id"]
            if subject in subjects:
                truth.add(media_id)
            for tag in tags:
                condition_pairs[tag]["potential"]["genuine"] += sum(face.subject == subject for face in item["faces_annotations"])
                condition_pairs[tag]["potential"]["impostor"] += sum(face.subject != subject for face in item["faces_annotations"])
            if embedding is None:
                continue
            for label, face in faces:
                if face.embedding is None:
                    continue
                score = SFaceAdapter.cosine_similarity(embedding, face.embedding)
                (query_genuine if subject == label else query_impostor).append(score)
                kind = "genuine" if subject == label else "impostor"
                (genuine if subject == label else impostor).append(score)
                for tag in tags:
                    condition_pairs[tag][kind].append(score)
                scores[media_id] = max(score, scores.get(media_id, -math.inf))
        ranking = sorted(scores, key=lambda key: (-scores[key], key))
        ranked.append((ranking, truth))
        thresholded.append(([key for key in ranking if scores[key] >= EVALUATION_REFERENCE_THRESHOLD], truth))
        tp = sum(score >= EVALUATION_REFERENCE_THRESHOLD for score in query_genuine)
        fp = sum(score >= EVALUATION_REFERENCE_THRESHOLD for score in query_impostor)
        fn = len(query_genuine) - tp
        contributions = {
            "far": (fp, len(query_impostor)), "tar": (tp, len(query_genuine)),
            "frr": (fn, len(query_genuine)), "precision": (tp, tp + fp),
            "f1": (2 * tp, 2 * tp + fp + fn),
            "rank_1": (int(bool(ranking and ranking[0] in truth)) if truth else 0, int(bool(truth))),
        }
        for k in ks:
            contributions[f"macro_recall_at_{k}"] = (len(set(ranking[:k]) & truth) / len(truth) if truth else 0, int(bool(truth)))
        uncertainty_records.append({"subject": subject, "metrics": contributions, "tags": tags})
    reference_counts = Counter()
    for ranking, truth in thresholded:
        returned = set(ranking)
        reference_counts.update({"correct_media": len(returned & truth), "incorrect_media": len(returned - truth),
                                 "missed_media": len(truth - returned)})
    observed_conditions = {tag for _, tag in condition_samples}
    conditions = {}
    for tag in sorted(set(expected_conditions) | observed_conditions):
        pairs = condition_pairs[tag]
        conditions[tag] = {
            "image_outcomes_by_role": {role: dict(condition_samples[(role, tag)]) for role in ("probe", "media")},
            "comparison_scope": "probes carrying this tag against all same-gallery media",
            "uncertainty": cluster_intervals([record for record in uncertainty_records if tag in record["tags"]]),
            "coverage_status": "empirical_only" if pairs["genuine"] and pairs["impostor"] else "insufficient_pair_classes",
            "pair_accounting": pair_accounting({key: pairs["potential"][key] for key in ("genuine", "impostor")}, pairs["genuine"], pairs["impostor"]),
            "verification": verification(pairs["genuine"], pairs["impostor"], []),
            "reference_classification": classification(pairs["genuine"], pairs["impostor"], EVALUATION_REFERENCE_THRESHOLD),
        }
    uncertainty = cluster_intervals(uncertainty_records)
    if len(genuine) + len(impostor) < sum(pair_coverage(cases).values()):
        uncertainty["warnings"].append("Unscored annotated comparisons remain outside verification intervals; inspect failure denominators.")
    return {
        "uncertainty": uncertainty,
        "samples": {"eligible": len(cases), "processed": len(cases), "failed": sum(failures.values()),
                    "successful": len(cases) - sum(failures.values()), "skipped": 0,
                    "failure_reasons": dict(failures), "skipped_reasons": {}},
        "conditions": conditions, "missing_condition_samples_by_role": dict(missing_conditions),
        "quality_categories": {
            category: {bucket: dict(values) for (name, bucket), values in quality_outcomes.items() if name == category}
            for category in sorted({name for name, _ in quality_outcomes})
        },
        "missing_expected_conditions": sorted(set(expected_conditions) - observed_conditions),
        "pair_accounting": pair_accounting(pair_coverage(cases), genuine, impostor),
        "reference_classification": classification(genuine, impostor, EVALUATION_REFERENCE_THRESHOLD),
        "retrieval_denominators": retrieval_denominators(ranked),
        "reference_retrieval_denominators": retrieval_denominators(thresholded),
        "metric_scope": "verification uses scored face pairs; retrieval retains failed queries and relevant media",
        "case_count": len(cases),
        "subject_count": len({face.subject for case in cases for face in case["_annotations"]}),
        "capture_count": len({case["labels"]["capture_id"] for case in cases}),
        "annotated_pair_counts": pair_coverage(cases),
        "scan_counts": dict(scans), "probe_condition_counts": dict(condition_counts["probe"]),
        "media_condition_counts": dict(condition_counts["media"]),
        "verification": verification(genuine, impostor, far_targets),
        "retrieval": retrieval(ranked, ks),
        "reference_retrieval": {**retrieval(thresholded, ks), **reference_counts},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("dataset_root", type=Path)
    parser.add_argument("--far", nargs="+", type=float, required=True)
    parser.add_argument("--k", nargs="+", type=int, default=[1, 5, 10])
    parser.add_argument("--annotation-min-iou", type=float, default=DEFAULT_MIN_IOU)
    parser.add_argument("--expected-condition", action="append", default=[])
    parser.add_argument("--smoke", action="store_true", help="allow correlated synthetic smoke fixtures")
    args = parser.parse_args()
    if any(not 0 <= target <= 1 for target in args.far) or min(args.k) < 1:
        parser.error("FAR targets must be within [0, 1] and K must be positive")
    try:
        validate_min_iou(args.annotation_min_iou)
    except ValueError as error:
        parser.error(str(error))
    # The legacy combined runner is retained for synthetic diagnostics only.
    if json.loads(args.manifest.read_text(encoding="utf-8")).get("dataset_type") != "synthetic":
        raise DatasetError("authorized cohorts require staged_evaluation and an approved freeze")
    check_environment(dataset_root=args.dataset_root)
    if args.smoke:
        cases = labelled_cases(args.manifest, args.dataset_root, smoke=True)
    else:
        report, cases = audit_dataset(args.manifest, args.dataset_root, args.annotation_min_iou)
        if not report["ready"]:
            raise DatasetError("dataset readiness failed: " + "; ".join(report["validation_errors"]))
    root = Path(__file__).parent
    metadata = reproducibility(root, args.manifest, cases)
    entries = load_dataset(args.manifest, args.dataset_root)
    exclusions = Counter(case["exclusion"] for case in entries if not case["eligible"])
    engine = FaceProcessingEngine(root / "models.json", root / "models")
    splits = {
        split: evaluate_split(engine, [case for case in cases if case["labels"]["split"] == split],
                              args.far, args.k, args.annotation_min_iou, args.expected_condition)
        for split in ("calibration", "evaluation")
    }
    calibration = splits["calibration"]["verification"]
    held_out = splits["evaluation"]["verification"]
    thresholds = {} if args.smoke else apply_calibration(calibration, held_out)
    if sha256_file(args.manifest) != metadata["manifest_sha256"] or any(
        sha256_file(case["_path"]) != case["sha256"].lower() for case in cases
    ):
        raise DatasetError("evaluation inputs changed during the run")
    samples = {"total": len(entries), "eligible": len(cases), "excluded": sum(exclusions.values()),
               "exclusion_reasons": dict(exclusions),
               "processed": sum(split.get("samples", {}).get("processed", 0) for split in splits.values()),
               "failed": sum(split.get("samples", {}).get("failed", 0) for split in splits.values()),
               "skipped": 0, "skipped_reasons": {}}
    print(json.dumps({"reproducibility": metadata, "samples": samples, "model": engine.recognition_model, "experimental_reference": EVALUATION_REFERENCE_THRESHOLD,
                      "mode": "synthetic_smoke" if args.smoke else "multi_identity",
                      "annotation_min_iou": args.annotation_min_iou,
                      "manifest_sha256": sha256_file(args.manifest),
                      "configuration": {"far_targets": args.far, "retrieval_k": args.k, "expected_conditions": args.expected_condition,
                                        "annotation_min_iou": args.annotation_min_iou,
                                        "reference_threshold": EVALUATION_REFERENCE_THRESHOLD,
                                        "threshold_rule": "score >= threshold",
                                        "detector": {"confidence": .9, "nms": .3, "top_k": 5000},
                                        "preprocessing": "validated PNG to BGR; YuNet landmarks; SFace alignCrop"},
                      "readiness": None if args.smoke else report,
                      "calibration_status": "blocked_synthetic_smoke" if args.smoke else (
                          "empirical_only" if thresholds else "blocked_missing_score_pairs"),
                      "splits": splits, "calibrated_thresholds_on_evaluation": thresholds}, allow_nan=False))


if __name__ == "__main__":
    main()
