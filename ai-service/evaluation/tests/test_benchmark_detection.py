from evaluation.benchmark_detection import summarize


def test_detection_benchmark_summary_is_deterministic():
    assert summarize([10.0, 20.0, 30.0]) == {
        "count": 3,
        "mean_ms": 20.0,
        "p50_ms": 20.0,
        "max_ms": 30.0,
    }


def test_detection_benchmark_summary_handles_empty_input():
    assert summarize([]) == {"count": 0, "mean_ms": None, "p50_ms": None, "max_ms": None}
