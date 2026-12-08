import numpy as np
import psycopg
import pytest

from evaluation.engine import EvaluationImage, ProcessingCode, ScanResult, ScannedFace
from evaluation.phase3_search import Phase3GallerySearch, SearchConfig, SearchError


MODEL = ("sface", "2021dec")
VECTOR = np.eye(1, 128, dtype=np.float32)[0]


class Engine:
    recognition_model = MODEL

    def __init__(self, faces=1, code=ProcessingCode.OK):
        self.faces = faces
        self.code = code

    def scan(self, query):
        if self.code != ProcessingCode.OK:
            return ScanResult(self.code)
        return ScanResult(ProcessingCode.OK, self.faces, faces=tuple(
            ScannedFace(i, ProcessingCode.OK, (1., 2., 10., 10.), 0., VECTOR)
            for i in range(self.faces)))


class Search(Phase3GallerySearch):
    def _rank(self, gallery, config, vector):
        return 0, []


def test_query_rejects_ambiguity_and_bad_selection():
    service = Search(Engine(2))
    query = EvaluationImage(b"synthetic", True)
    with pytest.raises(SearchError, match="multiple_query_faces"):
        service.search("synthetic-gallery", query, SearchConfig(MODEL, .4))
    with pytest.raises(SearchError, match="selected_face_not_found"):
        service.search("synthetic-gallery", query, SearchConfig(MODEL, .4), face_index=2)
    assert service.search("synthetic-gallery", query, SearchConfig(MODEL, .4), face_index=1)["selected_query_face"] == 1


@pytest.mark.parametrize("code", [ProcessingCode.INVALID_IMAGE, ProcessingCode.NO_FACE,
                                  ProcessingCode.DETECTION_FAILED, ProcessingCode.UNAUTHORIZED])
def test_query_failures_are_explicit(code):
    with pytest.raises(SearchError, match=code.value):
        Search(Engine(code=code)).search("synthetic-gallery", EvaluationImage(b"synthetic", True),
                                          SearchConfig(MODEL, .4))


def test_config_quality_scope_authorization_and_model():
    service = Search(Engine())
    query = EvaluationImage(b"synthetic", True)
    with pytest.raises(SearchError, match="minimum_edge"):
        service.search("synthetic-gallery", query, SearchConfig(MODEL, .4, min_face_edge=20))
    with pytest.raises(SearchError, match="mismatch"):
        service.search("synthetic-gallery", query, SearchConfig(("sface", "other"), .4))
    with pytest.raises(SearchError, match="authorization"):
        service.search("synthetic-gallery", EvaluationImage(b"synthetic", False), SearchConfig(MODEL, .4))
    with pytest.raises(ValueError, match="synthetic"):
        service.search("real-gallery", query, SearchConfig(MODEL, .4))
    for options in ({"limit": 0}, {"offset": -1}, {"metric": "euclidean"}, {"threshold": float("nan")},
                    {"min_face_edge": float("inf")}):
        with pytest.raises(ValueError):
            SearchConfig(MODEL, .4, **options) if "threshold" not in options else SearchConfig(MODEL, **options)


def test_database_failure_is_redacted(monkeypatch):
    service = Search(Engine())
    def unavailable(*args):
        raise psycopg.OperationalError("private database details")
    monkeypatch.setattr(service, "_rank", unavailable)
    with pytest.raises(SearchError, match="^database_unavailable$"):
        service.search("synthetic-gallery", EvaluationImage(b"synthetic", True), SearchConfig(MODEL, .4))
