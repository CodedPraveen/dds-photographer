import pytest

from evaluation.phase3_metrics import summarize_synthetic_queries
from evaluation.phase3_search import SearchError


def case(truth, ranked=None, failure=None):
    return {"dataset_type": "synthetic", "relevant_media": set(truth),
            "result": None if failure else {"results": [{"media_id": x} for x in ranked]},
            "failure": failure}


def test_complete_synthetic_retrieval_metrics():
    report = summarize_synthetic_queries([
        case(["a"], ["a", "x"]), case(["b"], ["x", "b"]), case([], []),
    ], (1, 2))
    assert report["samples"]["genuine"] == 2
    assert report["samples"]["impostor_or_no_match"] == 1
    assert report["recall_at_k"] == {"1": .5, "2": 1}
    assert report["precision_at_k"] == {"1": 1 / 3, "2": 1 / 3}


def test_failure_or_empty_cohort_cannot_produce_metric():
    report = summarize_synthetic_queries([case(["a"], failure="no_face")])
    assert report["samples"]["failure_reasons"] == {"no_face": 1}
    assert report["recall_at_k"]["1"] is None
    assert report["warning"] == "incomplete_query_cohort"
    assert summarize_synthetic_queries([])["precision_at_k"]["1"] is None


def test_rejects_unreviewed_or_held_out_shortcut():
    with pytest.raises(SearchError):
        summarize_synthetic_queries([{"dataset_type": "evaluation", "relevant_media": set(),
                                      "result": {"results": []}, "failure": None}])
    with pytest.raises(SearchError):
        summarize_synthetic_queries([case(["a"], ["a", "a"])])
