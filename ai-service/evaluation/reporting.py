"""Aggregate reporting helpers without changing recognition decisions."""

import platform
from datetime import datetime, timezone
from importlib.metadata import version
from uuid import uuid4

from .artifacts import load_manifest, sha256_file


def classification(genuine, impostor, threshold):
    tp = sum(threshold is not None and score >= threshold for score in genuine)
    fp = sum(threshold is not None and score >= threshold for score in impostor)
    fn = len(genuine) - tp
    supported = bool(genuine and impostor)
    return {
        "status": "empirical_only" if supported else "missing_pair_class",
        "threshold": threshold,
        "true_positive": tp, "false_positive": fp, "false_negative": fn,
        "true_negative": len(impostor) - fp,
        "precision": tp / (tp + fp) if supported and tp + fp else None,
        "recall": tp / len(genuine) if supported else None,
        "f1": 2 * tp / (2 * tp + fp + fn) if supported and 2 * tp + fp + fn else None,
        "denominators": {"precision": tp + fp, "recall": len(genuine),
                         "f1": 2 * tp + fp + fn},
    }


def pair_accounting(potential, genuine, impostor):
    scored = {"genuine": len(genuine), "impostor": len(impostor)}
    return {"potential": potential, "scored": scored,
            "unscored": {key: potential[key] - scored[key] for key in scored},
            "rate_denominators": {"far": len(impostor), "tar": len(genuine),
                                  "frr": len(genuine), "roc_auc": scored},
            "statistical_sufficiency": "not_established"}


def retrieval_denominators(results):
    truths = [truth for _, truth in results if truth]
    return {"rank_1": len(truths), "macro_recall_at_k": len(truths),
            "macro_recall_definition": "mean over enrolled queries of hits / relevant media",
            "relevant_media_per_enrolled_query": [len(truth) for truth in truths],
            "unenrolled_with_matches": "count among queries with no relevant media"}


def reproducibility(root, manifest, cases):
    models = load_manifest(root / "models.json")
    return {
        "report_version": "2.0", "run_id": str(uuid4()),
        "started_at_utc": datetime.now(timezone.utc).isoformat(),
        "python": platform.python_version(), "platform": platform.system(),
        "dependencies": {name: version(name) for name in
                         ("numpy", "opencv-contrib-python-headless", "fastapi")},
        "manifest_sha256": sha256_file(manifest),
        "model_manifest_sha256": sha256_file(root / "models.json"),
        "models": {key: {"id": item.id, "version": item.version, "sha256": item.sha256}
                   for key, item in models.items()},
        "eligible_image_sha256": sorted(case["sha256"] for case in cases),
        "evaluation_source_sha256": {path.name: sha256_file(path)
                                     for path in sorted(root.glob("*.py"))},
        "requirements_lock_sha256": sha256_file(root / "requirements.lock" if (root / "requirements.lock").exists() else root.parent / "requirements.lock"),
    }
