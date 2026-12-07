"""Offline, aggregate-only accuracy evaluation for labelled fixtures."""

import argparse
import json
import math
from collections import Counter
from pathlib import Path

from .dataset import DatasetError, load_dataset
from .engine import EvaluationImage, FaceProcessingEngine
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


def labelled_cases(manifest, root):
    cases = [case for case in load_dataset(manifest, root) if case["eligible"]]
    subject_splits = {}
    digest_splits = {}
    seen_media = set()
    for case in cases:
        labels = case.get("labels", {})
        split, role = labels.get("split"), labels.get("role")
        gallery = labels.get("gallery_id")
        subjects = labels.get("subjects")
        conditions = labels.get("conditions", [])
        if (
            split not in ("calibration", "evaluation") or role not in ("probe", "media")
            or not isinstance(gallery, str) or not gallery.startswith("synthetic-")
            or not isinstance(subjects, list) or len(subjects) != case["expected_face_count"]
            or any(not isinstance(subject, str) or not subject.strip() for subject in subjects)
            or not isinstance(conditions, list)
            or any(not isinstance(condition, str) or not condition.strip() for condition in conditions)
        ):
            raise DatasetError("invalid evaluation labels")
        if role == "probe" and len(subjects) != 1:
            raise DatasetError("a probe requires one labelled face")
        if role == "media":
            media_id = labels.get("media_id")
            if not isinstance(media_id, str) or not media_id.startswith("synthetic-"):
                raise DatasetError("a gallery image requires a synthetic media ID")
            key = (split, gallery, media_id)
            if key in seen_media:
                raise DatasetError("duplicate scoped media ID")
            seen_media.add(key)
        for subject in subjects:
            if subject_splits.setdefault(subject, split) != split:
                raise DatasetError("subject identity crosses splits")
        if digest_splits.setdefault(case["sha256"].lower(), split) != split:
            raise DatasetError("image checksum crosses splits")
    return cases


def evaluate_split(engine, cases, far_targets, ks):
    media, probes, scans, media_conditions = [], [], Counter(), Counter()
    for case in cases:
        labels = case["labels"]
        image = EvaluationImage(case["_path"].read_bytes(), True)
        if labels["role"] == "probe":
            result = engine.process(image)
            probes.append((labels, result.embedding, case["sha256"].lower()))
            scans[f"probe:{result.code}"] += 1
            continue
        scan = engine.scan(image)
        media_conditions.update(set(labels.get("conditions", [])))
        scans[f"media:{scan.code}"] += 1
        faces = ()
        if scan.face_count == len(labels["subjects"]):
            faces = sorted(scan.faces, key=lambda f: (*f.detection[:2], f.face_index))
        else:
            scans["media:label_count_mismatch"] += 1
        media.append((labels, faces, case["sha256"].lower()))

    genuine, impostor, ranked, thresholded = [], [], [], []
    condition_counts = Counter()
    for labels, embedding, probe_digest in probes:
        truth, scores = set(), {}
        subject, = labels["subjects"]
        for condition in set(labels.get("conditions", [])):
            condition_counts[condition] += 1
        for item, faces, media_digest in media:
            if item["gallery_id"] != labels["gallery_id"]:
                continue
            if media_digest == probe_digest:
                continue
            media_id = item["media_id"]
            if subject in item["subjects"]:
                truth.add(media_id)
            if embedding is None:
                continue
            for label, face in zip(item["subjects"], faces):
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
        "case_count": len(cases), "subject_count": len({s for c in cases for s in c["labels"]["subjects"]}),
        "scan_counts": dict(scans), "probe_condition_counts": dict(condition_counts),
        "media_condition_counts": dict(media_conditions),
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
    args = parser.parse_args()
    if any(not 0 <= target <= 1 for target in args.far) or min(args.k) < 1:
        parser.error("FAR targets must be within [0, 1] and K must be positive")
    check_environment(dataset_root=args.dataset_root)
    cases = labelled_cases(args.manifest, args.dataset_root)
    root = Path(__file__).parent
    engine = FaceProcessingEngine(root / "models.json", root / "models")
    splits = {
        split: evaluate_split(engine, [case for case in cases if case["labels"]["split"] == split], args.far, args.k)
        for split in ("calibration", "evaluation")
    }
    calibration = splits["calibration"]["verification"]
    held_out = splits["evaluation"]["verification"]
    thresholds = {
        target: threshold_point(held_out["genuine_scores"], held_out["impostor_scores"], point["threshold"])
        for target, point in calibration["operating_points"].items() if point is not None
    }
    print(json.dumps({"model": engine.recognition_model, "experimental_reference": EVALUATION_REFERENCE_THRESHOLD,
                      "splits": splits, "calibrated_thresholds_on_evaluation": thresholds}, allow_nan=False))


if __name__ == "__main__":
    main()
