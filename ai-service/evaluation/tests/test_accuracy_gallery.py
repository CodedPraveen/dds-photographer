import pytest

from evaluation import accuracy_gallery
from evaluation.accuracy_gallery import retrieval, verification
from evaluation.dataset import DatasetError


def test_verification_known_overlap_ties_and_far_operating_points():
    result = verification([.9, .5], [.5, .1], [0, .5])
    assert result["auc"] == .875
    assert result["reference"]["far"] == .5
    assert result["reference"]["frr"] == 0
    assert result["operating_points"]["0"]["tar"] == .5
    assert result["operating_points"]["0.5"]["tar"] == 1
    assert verification([.9], [], [0])["auc"] is None


def test_retrieval_counts_misses_unenrolled_and_duplicates_in_denominator():
    result = retrieval([(["a", "c"], {"a", "b"}), ([], {"a"}), (["c"], set())], [1, 2])
    assert result["rank_1"] == .5
    assert result["macro_recall_at_k"] == {"1": .25, "2": .25}
    assert result["unenrolled_with_matches"] == 1
    assert retrieval([], [1])["rank_1"] is None


@pytest.mark.parametrize(("subjects", "digests", "error"), [
    (("same", "same"), ("a", "b"), "subject identity crosses splits"),
    (("a", "b"), ("same", "same"), "image checksum crosses splits"),
])
def test_labelled_cases_reject_cross_split_leakage(monkeypatch, subjects, digests, error):
    cases = [
        {"eligible": True, "expected_face_count": 1, "sha256": digest,
         "labels": {"split": split, "role": "probe", "gallery_id": "synthetic-scope", "subjects": [subject]}}
        for split, subject, digest in zip(("calibration", "evaluation"), subjects, digests, strict=True)
    ]
    monkeypatch.setattr(accuracy_gallery, "load_dataset", lambda *_: cases)
    with pytest.raises(DatasetError, match=error):
        accuracy_gallery.labelled_cases(None, None)
