"""Offline, aggregate-only accuracy evaluation for labelled fixtures."""

import argparse
import json
import math
from collections import Counter
from pathlib import Path

from .accuracy_annotations import (
    DEFAULT_MIN_IOU, AnnotationMismatch, associate_faces, labelled_cases, pair_coverage, validate_min_iou,
)
from .dataset import DatasetError
from .dataset_readiness import audit_dataset
from .engine import EvaluationImage, FaceProcessingEngine, ProcessingCode
from .gallery import EVALUATION_REFERENCE_THRESHOLD
from .isolation import check_environment
from .sface import SFaceAdapter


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
    return {
        "enrolled_queries": n,
        "unenrolled_queries": len(results) - n,
        "unenrolled_with_matches": sum(bool(ranking) for ranking, truth in results if not truth),
        "rank_1": sum(bool(ranking and ranking[0] in truth) for ranking, truth in enrolled) / n if n else None,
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


def evaluate_split(engine, cases, far_targets, ks, min_iou=DEFAULT_MIN_IOU):
    media, probes, scans = [], [], Counter()
    condition_counts = {"probe": Counter(), "media": Counter()}
    for case in cases:
        labels = case["labels"]
        role = labels["role"]
        annotations = case["_annotations"]
        image = EvaluationImage(case["_path"].read_bytes(), True)
        scan = engine.scan(image)
        condition_counts[role].update(set(labels.get("conditions", [])))
        code = ProcessingCode.MULTIPLE_FACES if role == "probe" and (scan.face_count or 0) > 1 else scan.code
        scans[f"{role}:{code}"] += 1
        for face in scan.faces:
            scans[f"{role}:face_{face.code}"] += 1
        try:
            matched = associate_faces(annotations, scan, min_iou)
            scans[f"{role}:annotations_verified"] += 1
        except AnnotationMismatch as error:
            matched = ()
            scans[f"{role}:annotation_{error}"] += 1
        if role == "probe":
            probes.append((labels["gallery_id"], annotations[0].subject, matched[0][1].embedding if matched else None))
        else:
            media.append((labels, {face.subject for face in annotations}, matched))

    genuine, impostor, ranked, thresholded = [], [], [], []
    for gallery, subject, embedding in probes:
        truth, scores = set(), {}
        for item, subjects, faces in media:
            if item["gallery_id"] != gallery:
                continue
            media_id = item["media_id"]
            if subject in subjects:
                truth.add(media_id)
            if embedding is None:
                continue
            for label, face in faces:
                if face.embedding is None:
                    continue
                score = SFaceAdapter.cosine_similarity(embedding, face.embedding)
                (genuine if subject == label else impostor).append(score)
                scores[media_id] = max(score, scores.get(media_id, -math.inf))
        ranking = sorted(scores, key=lambda key: (-scores[key], key))
        ranked.append((ranking, truth))
        thresholded.append(([key for key in ranking if scores[key] >= EVALUATION_REFERENCE_THRESHOLD], truth))
    reference_counts = Counter()
    for ranking, truth in thresholded:
        returned = set(ranking)
        reference_counts.update({"correct_media": len(returned & truth), "incorrect_media": len(returned - truth),
                                 "missed_media": len(truth - returned)})
    return {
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
    parser.add_argument("--smoke", action="store_true", help="allow correlated synthetic smoke fixtures")
    args = parser.parse_args()
    if any(not 0 <= target <= 1 for target in args.far) or min(args.k) < 1:
        parser.error("FAR targets must be within [0, 1] and K must be positive")
    try:
        validate_min_iou(args.annotation_min_iou)
    except ValueError as error:
        parser.error(str(error))
    check_environment(dataset_root=args.dataset_root)
    if args.smoke:
        cases = labelled_cases(args.manifest, args.dataset_root, smoke=True)
    else:
        report, cases = audit_dataset(args.manifest, args.dataset_root, args.annotation_min_iou)
        if not report["ready"]:
            raise DatasetError("dataset readiness failed: " + "; ".join(report["validation_errors"]))
    root = Path(__file__).parent
    engine = FaceProcessingEngine(root / "models.json", root / "models")
    splits = {
        split: evaluate_split(engine, [case for case in cases if case["labels"]["split"] == split],
                              args.far, args.k, args.annotation_min_iou)
        for split in ("calibration", "evaluation")
    }
    calibration = splits["calibration"]["verification"]
    held_out = splits["evaluation"]["verification"]
    thresholds = apply_calibration(calibration, held_out)
    print(json.dumps({"model": engine.recognition_model, "experimental_reference": EVALUATION_REFERENCE_THRESHOLD,
                      "mode": "synthetic_smoke" if args.smoke else "multi_identity",
                      "annotation_min_iou": args.annotation_min_iou,
                      "splits": splits, "calibrated_thresholds_on_evaluation": thresholds}, allow_nan=False))


if __name__ == "__main__":
    main()
