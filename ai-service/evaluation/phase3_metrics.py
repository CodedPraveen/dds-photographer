"""Synthetic-only retrieval accounting; held-out assessment stays in staged_evaluation."""

from .phase3_search import SearchError


def summarize_synthetic_queries(cases, ks=(1, 5, 10)):
    """Each case has reviewed relevant media IDs and a result or failure code."""
    if (not isinstance(ks, tuple) or not ks or any(type(k) is not int or k < 1 for k in ks)):
        raise SearchError("positive ranking cutoffs required")
    if not isinstance(cases, (list, tuple)):
        raise SearchError("synthetic query cases required")
    counts = {"total": len(cases), "processed": 0, "failed": 0,
              "genuine": 0, "impostor_or_no_match": 0, "failure_reasons": {}}
    eligible = []
    for case in cases:
        if not isinstance(case, dict) or case.get("dataset_type") != "synthetic":
            raise SearchError("only synthetic query accounting is supported here")
        truth = case.get("relevant_media")
        result = case.get("result")
        failure = case.get("failure")
        if (not isinstance(truth, (set, frozenset)) or not all(isinstance(x, str) for x in truth)
                or (result is None) == (failure is None)):
            raise SearchError("reviewed relevance and exactly one outcome are required")
        counts["genuine" if truth else "impostor_or_no_match"] += 1
        if failure is not None:
            if not isinstance(failure, str) or not failure:
                raise SearchError("invalid failure reason")
            counts["failed"] += 1
            counts["failure_reasons"][failure] = counts["failure_reasons"].get(failure, 0) + 1
            continue
        if not isinstance(result, dict) or not isinstance(result.get("results"), list):
            raise SearchError("invalid search result")
        ranked = [item.get("media_id") for item in result["results"]]
        if any(not isinstance(x, str) for x in ranked) or len(set(ranked)) != len(ranked):
            raise SearchError("invalid or duplicate ranked media")
        counts["processed"] += 1
        eligible.append((ranked, truth))
    genuine = [(ranked, truth) for ranked, truth in eligible if truth]
    return {"samples": counts, "unit": "query", "scope": "synthetic smoke only; not held-out accuracy",
            "recall_at_k": {str(k): sum(bool(set(ranked[:k]) & truth) for ranked, truth in genuine) / len(genuine)
                            if genuine and not counts["failed"] else None for k in ks},
            "precision_at_k": {str(k): sum(len(set(ranked[:k]) & truth) / k
                                            for ranked, truth in eligible) / len(eligible)
                               if eligible and not counts["failed"]
                               else None for k in ks},
            "warning": "incomplete_query_cohort" if counts["failed"] else
                       "empty_or_unsupported_cohort" if not eligible else None}
