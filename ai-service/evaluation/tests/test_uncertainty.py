import math

import pytest

from evaluation.uncertainty import cluster_intervals
from evaluation import accuracy_gallery as runner
from evaluation.tests.test_accuracy_gallery import synthetic_cases


def rows(values):
    return [{"subject": str(index), "metrics": {"rank_1": (value, 1)}} for index, value in enumerate(values)]


def test_reproducible_cluster_interval_and_known_estimate():
    result = cluster_intervals(rows([0, 1, 0, 1]))
    assert result == cluster_intervals(rows([0, 1, 0, 1]))
    metric = result["metrics"]["rank_1"]
    assert metric["estimate"] == .5
    assert metric["status"] == "valid_with_uncertainty"
    assert metric["interval"] == [0, 1]
    assert result["statistical_sufficiency"] == "not_established"


def test_repeated_probes_are_one_subject_cluster():
    data = rows([0, 1])
    data[1]["subject"] = "0"
    metric = cluster_intervals(data)["metrics"]["rank_1"]
    assert metric["estimate"] == .5
    assert metric["contributing_subjects"] == 1
    assert metric["status"] == "insufficient_sample_size"
    assert metric["interval"] is None


@pytest.mark.parametrize("values", [[0, 0], [1, 1], [.5, .5]])
def test_zero_events_all_events_and_invariant_samples_withhold_interval(values):
    metric = cluster_intervals(rows(values))["metrics"]["rank_1"]
    assert metric["interval"] is None
    assert metric["status"] == "insufficient_variation"


def test_empty_and_incomplete_cohorts():
    assert cluster_intervals([])["status"] == "missing_or_incomplete_cohort"
    data = [{"subject": "a", "metrics": {"tar": (0, 0), "far": (1, 1), "precision": (0, 1)}}]
    result = cluster_intervals(data)
    assert result["metrics"]["tar"]["status"] == "missing_or_incomplete_cohort"
    assert result["metrics"]["precision"]["estimate"] is None
    assert result["unsupported"]["auc"]["status"] == "unsupported_metric"


@pytest.mark.parametrize("kwargs", [{"confidence": 0}, {"confidence": math.nan},
    {"confidence": True}, {"repetitions": 1}, {"repetitions": 10001}, {"seed": -1}])
def test_invalid_configuration(kwargs):
    with pytest.raises(ValueError):
        cluster_intervals(rows([0, 1]), **kwargs)


@pytest.mark.parametrize("pair", [(-1, 1), (2, 1), (math.inf, 2), (0, -1), None, (True, 1)])
def test_invalid_metric_contributions(pair):
    with pytest.raises(ValueError):
        cluster_intervals([{"subject": "a", "metrics": {"rank_1": pair}}])


def test_undefined_resamples_are_reported():
    data = rows([0, 1])
    data[0]["metrics"]["rank_1"] = (0, 0)
    data.append({"subject": "c", "metrics": {"rank_1": (0, 1)}})
    assert cluster_intervals(data)["metrics"]["rank_1"]["status"] == "incomplete_resamples"


def test_runner_attaches_uncertainty_without_changing_metrics(synthetic_cases):
    engine, cases = synthetic_cases
    result = runner.evaluate_split(engine, cases, [0], [1, 5])
    metrics = result["uncertainty"]["metrics"]
    assert metrics["far"]["estimate"] == result["verification"]["reference"]["far"]
    assert metrics["frr"]["estimate"] == pytest.approx(result["verification"]["reference"]["frr"])
    assert metrics["precision"]["estimate"] == result["reference_classification"]["precision"]
    assert metrics["f1"]["estimate"] == result["reference_classification"]["f1"]
    assert metrics["macro_recall_at_5"]["estimate"] == result["retrieval"]["macro_recall_at_k"]["5"]
    assert result["uncertainty"]["subject_clusters"] == 2
    assert "subject-" not in str(result["uncertainty"])
