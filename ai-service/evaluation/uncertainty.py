"""Exploratory probe-subject cluster intervals conditional on a fixed gallery."""

from collections import defaultdict
import math

import numpy as np


def cluster_intervals(records, *, confidence=.95, repetitions=2000, seed=417):
    """Records contain subject and metric -> (numerator, denominator) contributions."""
    if (type(confidence) not in (int, float) or not math.isfinite(confidence)
            or not 0 < confidence < 1):
        raise ValueError("confidence must be finite and within (0, 1)")
    if type(repetitions) is not int or not 100 <= repetitions <= 10000:
        raise ValueError("repetitions must be an integer within [100, 10000]")
    if type(seed) is not int or not 0 <= seed < 2**32:
        raise ValueError("seed must be an integer within [0, 2**32)")
    groups = defaultdict(lambda: defaultdict(lambda: np.zeros(2)))
    names = set()
    for record in records:
        if not isinstance(record, dict) or not isinstance(record.get("metrics"), dict):
            raise ValueError("record requires subject and metric contributions")
        subject = record.get("subject")
        if not isinstance(subject, str) or not subject.strip():
            raise ValueError("subject cluster is required")
        for name, pair in record["metrics"].items():
            if (not isinstance(pair, (list, tuple)) or len(pair) != 2 or any(type(v) not in (int, float) or not math.isfinite(v) for v in pair)
                    or not 0 <= pair[0] <= pair[1]):
                raise ValueError("metric contributions must satisfy 0 <= numerator <= denominator")
            groups[subject][name] += pair
            names.add(name)
    rng = np.random.default_rng(seed)
    subjects = sorted(groups)
    weights = rng.multinomial(len(subjects), [1 / len(subjects)] * len(subjects), size=repetitions) if subjects else None
    pair_classes_present = all(
        sum(groups[subject][name][1] for subject in subjects) > 0 for name in ("far", "tar")
    )
    metrics = {}
    for name in sorted(names):
        contributions = np.array([groups[subject][name] for subject in subjects])
        numerator, denominator = contributions.sum(axis=0)
        active = contributions[:, 1] > 0
        count = int(active.sum())
        result = {"estimate": float(numerator / denominator) if denominator else None,
                  "numerator": float(numerator), "denominator": float(denominator),
                  "contributing_subjects": count, "interval": None}
        if name in ("precision", "f1") and not pair_classes_present:
            result["estimate"] = None
            result["status"] = "missing_or_incomplete_cohort"
        elif not denominator:
            result["status"] = "missing_or_incomplete_cohort"
        elif count < 2:
            result["status"] = "insufficient_sample_size"
        else:
            draws = weights @ contributions
            valid = draws[:, 1] > 0
            result["valid_repetitions"] = int(valid.sum())
            if not valid.all():
                result["status"] = "incomplete_resamples"
            else:
                ratios = draws[:, 0] / draws[:, 1]
                if np.ptp(ratios) == 0:
                    result["status"] = "insufficient_variation"
                else:
                    alpha = (1 - confidence) / 2
                    result["interval"] = np.quantile(ratios, [alpha, 1 - alpha]).tolist()
                    result["status"] = "valid_with_uncertainty"
        metrics[name] = result
    return {
        "method": "probe_subject_cluster_percentile_bootstrap",
        "scope": "conditional on fixed gallery, processing and threshold; exploratory",
        "confidence": confidence, "repetitions": repetitions, "seed": seed,
        "subject_clusters": len(subjects), "metrics": metrics,
        "status": "available" if records else "missing_or_incomplete_cohort",
        "statistical_sufficiency": "not_established",
        "warnings": ["No approved sample-size or interval-width acceptance limits exist.",
                     "Subject independence and fixed-gallery sampling assumptions require review.",
                     "Zero/all events and invariant outcomes cannot establish zero uncertainty.",
                     "Intervals are pointwise; no multiplicity correction or calibration-selection uncertainty."],
        "unsupported": {"auc": {"status": "unsupported_metric", "reason": "requires joint score-distribution inference"},
                        "calibrated_operating_points": {"status": "unsupported_metric", "reason": "selection and gallery uncertainty not implemented"}},
    }
