import json

import pytest

from evaluation import accuracy_gallery as runner
from evaluation.reporting import classification
from evaluation.tests.test_accuracy_gallery import synthetic_cases


def test_failure_pair_and_condition_denominators(synthetic_cases):
    engine, cases = synthetic_cases
    cases[0]["labels"]["conditions"] = []
    report = runner.evaluate_split(engine, cases, [0], [1, 5], expected_conditions=["occlusion"])
    assert report["samples"] == {
        "eligible": 7, "processed": 7, "failed": 3, "successful": 4, "skipped": 0,
        "failure_reasons": {"detection_failed": 1, "annotation_missing_match": 1, "embedding_failed": 1},
        "skipped_reasons": {},
    }
    assert report["pair_accounting"]["scored"] == {"genuine": 3, "impostor": 3}
    assert report["pair_accounting"]["potential"] == {"genuine": 6, "impostor": 6}
    assert report["pair_accounting"]["unscored"] == {"genuine": 3, "impostor": 3}
    assert report["retrieval_denominators"]["rank_1"] == 2
    assert report["missing_condition_samples_by_role"] == {"probe": 1}
    assert report["missing_expected_conditions"] == ["occlusion"]
    assert report["conditions"]["occlusion"]["coverage_status"] == "insufficient_pair_classes"
    assert report["conditions"]["occlusion"]["reference_classification"]["f1"] is None
    assert report["reference_classification"]["precision"] == pytest.approx(2 / 3)
    assert report["reference_classification"]["f1"] == pytest.approx(2 / 3)


@pytest.mark.parametrize("genuine,impostor,threshold,precision,f1", [
    ([], [], .5, None, None), ([.9], [], .5, None, None),
    ([], [.8], .5, None, None), ([.1], [.1], .5, None, 0),
    ([.9], [.8], .5, .5, 2 / 3), ([.9], [.1], None, None, 0),
])
def test_classification_zero_and_missing_denominators(genuine, impostor, threshold, precision, f1):
    result = classification(genuine, impostor, threshold)
    assert result["precision"] == precision
    assert result["f1"] == f1


def test_empty_cohort_reports_no_metrics():
    report = runner.evaluate_split(None, [], [0], [1])
    assert report["samples"]["processed"] == 0
    assert report["verification"]["auc"] is None
    assert report["reference_classification"]["f1"] is None
    assert report["retrieval"]["rank_1"] is None


def test_excluded_samples_and_reproducibility(synthetic_cases, monkeypatch, capsys):
    engine, cases = synthetic_cases
    manifest = cases[0]["_path"].parent / "manifest.json"
    data = json.loads(manifest.read_text())
    data["cases"].append({"id": "excluded", "eligible": False, "exclusion": "unclear_consent",
                          "path": "absent.png"})
    manifest.write_text(json.dumps(data))
    engine.recognition_model = ("sface", "2021dec")
    monkeypatch.setattr(runner, "check_environment", lambda **_: None)
    monkeypatch.setattr(runner, "FaceProcessingEngine", lambda *_: engine)
    monkeypatch.setattr("sys.argv", ["accuracy_gallery", str(manifest), str(manifest.parent), "--far", "0"])
    runner.main()
    report = json.loads(capsys.readouterr().out)
    assert report["samples"]["total"] == 8
    assert report["samples"]["excluded"] == 1
    assert report["samples"]["processed"] == 7
    assert report["samples"]["failed"] == 3
    assert report["samples"]["exclusion_reasons"] == {"unclear_consent": 1}
    assert len(report["reproducibility"]["eligible_image_sha256"]) == 7
    assert report["reproducibility"]["models"]["sface"]["version"] == "2021dec"
    assert report["reproducibility"]["manifest_sha256"] == report["manifest_sha256"]


def test_missing_annotations_rejected_before_engine(synthetic_cases, monkeypatch):
    engine, cases = synthetic_cases
    manifest = cases[0]["_path"].parent / "manifest.json"
    data = json.loads(manifest.read_text())
    data["cases"][0]["labels"]["faces"] = []
    manifest.write_text(json.dumps(data))
    monkeypatch.setattr(runner, "check_environment", lambda **_: None)
    monkeypatch.setattr(runner, "FaceProcessingEngine", lambda *_: pytest.fail("model initialized"))
    monkeypatch.setattr("sys.argv", ["accuracy_gallery", str(manifest), str(manifest.parent), "--far", "0"])
    with pytest.raises(runner.DatasetError, match="readiness failed"):
        runner.main()


def test_failed_probe_remains_in_retrieval_denominator(synthetic_cases):
    from evaluation.engine import ScanResult, ProcessingCode
    engine, cases = synthetic_cases
    scan = engine.scan
    failed_data = cases[0]["_path"].read_bytes()
    engine.scan = lambda image: ScanResult(ProcessingCode.DETECTION_FAILED) if image.data == failed_data else scan(image)
    report = runner.evaluate_split(engine, cases, [0], [1])
    assert report["samples"]["failed"] == 4
    assert report["retrieval_denominators"]["rank_1"] == 2
    assert report["retrieval"]["rank_1"] == .5
    assert report["pair_accounting"]["scored"] == {"genuine": 1, "impostor": 2}


def test_input_changes_abort_report(synthetic_cases, monkeypatch):
    engine, cases = synthetic_cases
    manifest = cases[0]["_path"].parent / "manifest.json"
    engine.recognition_model = ("sface", "2021dec")
    scan = engine.scan
    def changed_scan(image):
        manifest.write_text(manifest.read_text() + " ")
        return scan(image)
    engine.scan = changed_scan
    monkeypatch.setattr(runner, "check_environment", lambda **_: None)
    monkeypatch.setattr(runner, "FaceProcessingEngine", lambda *_: engine)
    monkeypatch.setattr("sys.argv", ["accuracy_gallery", str(manifest), str(manifest.parent), "--far", "0"])
    with pytest.raises(runner.DatasetError, match="inputs changed"):
        runner.main()
