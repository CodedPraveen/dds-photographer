import os
import struct
import zlib
from pathlib import Path

import cv2
import numpy as np
import pytest

from evaluation import engine as engine_module
from evaluation.engine import EngineSetupError, EvaluationImage, FaceProcessingEngine, MAX_BATCH_SIZE, ProcessingCode
from evaluation.images import MAX_IMAGE_BYTES, MAX_IMAGE_EDGE, ImageError, preprocess_image
from evaluation.isolation import IsolationError
from evaluation.sface import SFaceAdapter, SFaceError
from evaluation.yunet import YuNetAdapter, YuNetError
from evaluation.tests.test_harness import FACE_ROW, FakeCv2, FakeYuNetCv2, approved_sface, approved_yunet


ROOT = Path(__file__).parents[1]
FIXTURE = Path(__file__).with_name("fixtures") / "synthetic-portrait.png"


def png(image):
    success, data = cv2.imencode(".png", image)
    assert success
    return data.tobytes()


@pytest.fixture
def bgr():
    return np.full((4, 4, 3), (20, 80, 200), dtype=np.uint8)


def test_preprocessing_preserves_bgr_and_makes_strided_arrays_contiguous(bgr):
    assert np.array_equal(preprocess_image(png(bgr)), bgr)
    strided = bgr[:, ::-1]
    normalized = preprocess_image(strided)
    assert normalized.flags.c_contiguous and np.array_equal(normalized, strided)


@pytest.mark.parametrize("source", [
    b"", b"corrupt", b"\xff\xd8\xff\xd9", None, "face.png",
    np.empty((0, 4, 3), np.uint8), np.empty((4, 4), np.uint8),
    np.empty((4, 4, 4), np.uint8), np.empty((4, 4, 3), np.uint16),
    np.broadcast_to(np.uint8(0), (2001, 2000, 3)),
    np.broadcast_to(np.uint8(0), (1, MAX_IMAGE_EDGE + 1, 3)),
])
def test_invalid_array_and_unsupported_input_are_rejected(source):
    with pytest.raises(ImageError):
        preprocess_image(source)


def test_invalid_encoded_images_are_rejected_before_decoding(bgr, monkeypatch):
    valid = png(bgr)
    broken_crc = valid[:29] + bytes([valid[29] ^ 1]) + valid[30:]
    oversized_header = valid[:16] + struct.pack(">II", 2001, 2000) + valid[24:]
    oversized_header = oversized_header[:29] + struct.pack(">I", zlib.crc32(oversized_header[12:29])) + oversized_header[33:]
    cases = [valid[:-1], valid + b"trailer", broken_crc, oversized_header, b"x" * (MAX_IMAGE_BYTES + 1),
             png(bgr[:, :, 0]), png(np.zeros((4, 4, 4), np.uint8)), png(bgr.astype(np.uint16))]
    monkeypatch.setattr(cv2, "imdecode", lambda *_: pytest.fail("invalid data reached the decoder"))
    for data in cases:
        with pytest.raises(ImageError):
            preprocess_image(data)


@pytest.mark.parametrize("compressed", [
    b"invalid deflate stream", zlib.compress(bytes(51)), zlib.compress(bytes(53)),
    zlib.compress(bytes(52)) + b"trailer", zlib.compress(b"\x05" + bytes(51)),
])
def test_corrupt_png_payload_with_valid_chunk_crc_is_rejected(bgr, compressed):
    valid = png(bgr)
    payload = b"IDAT" + compressed
    corrupted = valid[:33] + struct.pack(">I", len(payload) - 4) + payload
    corrupted += struct.pack(">I", zlib.crc32(payload)) + valid[-12:]
    with pytest.raises(ImageError):
        preprocess_image(corrupted)


def png_chunk(kind, payload=b""):
    content = kind + payload
    return struct.pack(">I", len(payload)) + content + struct.pack(">I", zlib.crc32(content))


def test_png_accepts_only_header_then_consecutive_data_then_one_empty_end(bgr, monkeypatch):
    source = png(bgr)
    signature, header, image_data, end = source[:8], source[8:33], source[33:-12], source[-12:]
    stream = zlib.compress((b"\x00" + bgr[0, :, ::-1].tobytes()) * len(bgr))
    first, second = png_chunk(b"IDAT", stream[:5]), png_chunk(b"IDAT", stream[5:])
    split = signature + header + first + png_chunk(b"IDAT") + second + end
    assert np.array_equal(preprocess_image(split), bgr)

    monkeypatch.setattr(cv2, "imdecode", lambda *_: pytest.fail("malformed chunks reached the decoder"))
    for chunks in (
        image_data + header + end,
        header + header + image_data + end,
        header + first + png_chunk(b"tEXt", b"a\x00b") + second + end,
        header + end,
        header + image_data + png_chunk(b"IEND", b"x"),
        header + image_data + end + end,
        header + image_data + end + image_data,
        header + struct.pack(">I", 0x7fffffff) + b"IDAT" + end,
    ):
        with pytest.raises(ImageError):
            preprocess_image(signature + chunks)


class ControlledDetector:
    rows = None

    def setInputSize(self, size):
        self.size = size

    def detect(self, image):
        assert self.size == (image.shape[1], image.shape[0])
        return 1, self.rows


@pytest.fixture
def adapters(tmp_path):
    yunet = YuNetAdapter(approved_yunet(tmp_path), tmp_path, cv2_module=FakeYuNetCv2)
    yunet.detector = ControlledDetector()
    sface = SFaceAdapter(approved_sface(tmp_path), tmp_path, cv2_module=FakeCv2)
    return yunet, sface


@pytest.mark.parametrize("rows,count", [(None, 0), (np.empty((0, 15), np.float32), 0), ([FACE_ROW], 1), ([FACE_ROW, FACE_ROW], 2)])
def test_yunet_preserves_valid_detection_rows(adapters, bgr, rows, count):
    detector, _ = adapters
    detector.detector.rows = rows
    actual, elapsed = detector.detect_faces(bgr)
    assert elapsed >= 0
    if rows is None:
        assert actual is None
    else:
        np.testing.assert_array_equal(actual, np.asarray(rows, dtype=np.float32))
    assert detector.detect_image(bgr)[0] == count


@pytest.mark.parametrize("rows", [
    FACE_ROW, [[]], [FACE_ROW + [0]], [[str(value) for value in FACE_ROW]],
    [[0, 0, 0, *FACE_ROW[3:]]], [[*FACE_ROW[:-1], 1.1]],
    [[*FACE_ROW[:5], float("nan"), *FACE_ROW[6:]]],
    [[float("inf"), *FACE_ROW[1:]]], [[1e100, *FACE_ROW[1:]]],
])
def test_yunet_rejects_malformed_output(adapters, bgr, rows):
    detector, _ = adapters
    detector.detector.rows = rows
    with pytest.raises(YuNetError, match="invalid face detector output"):
        detector.detect_faces(bgr)


@pytest.mark.parametrize("row", [None, FACE_ROW[:-1], [*FACE_ROW[:4], *([1] * 10), 1], [FACE_ROW, FACE_ROW]])
def test_sface_rejects_invalid_alignment_input(adapters, bgr, row, monkeypatch):
    _, recognizer = adapters
    monkeypatch.setattr(recognizer.recognizer, "alignCrop", lambda *_: pytest.fail("invalid landmarks reached alignment"))
    with pytest.raises(SFaceError):
        recognizer.extract_embedding(bgr, row)


@pytest.mark.parametrize("vector", [
    np.ones(127), np.ones(129), np.ones((2, 64)), np.zeros(128),
    np.full(128, np.inf), np.full(128, np.nan), np.full(128, "1"), np.full(128, 1e100),
])
def test_sface_rejects_invalid_embedding(adapters, bgr, vector, monkeypatch):
    _, recognizer = adapters
    monkeypatch.setattr(recognizer.recognizer, "feature", lambda *_: vector)
    with pytest.raises(SFaceError):
        recognizer.extract_embedding(bgr, FACE_ROW)


def test_cosine_validates_inputs_and_handles_extreme_finite_values():
    similarity = SFaceAdapter.cosine_similarity
    assert similarity([1, 0], [0, 1]) == 0
    assert similarity([1e308, 0], [-1e308, 0]) == -1
    assert similarity([1e-308, 0], [1e-308, 0]) == 1
    for first, second in [([], []), ([1], [1, 2]), ([1], [0]), ([1], [np.nan]),
                          (np.ones((2, 2)), np.ones(4)), (["1"], ["1"]), ([1j], [1j])]:
        with pytest.raises(SFaceError):
            similarity(first, second)


@pytest.fixture
def engine(adapters, monkeypatch):
    detector, recognizer = adapters
    monkeypatch.setattr(engine_module, "check_environment", lambda **_: None)
    monkeypatch.setattr(engine_module, "load_manifest", lambda _: {"yunet": None, "sface": None})
    monkeypatch.setattr(engine_module, "YuNetAdapter", lambda *_: detector)
    monkeypatch.setattr(engine_module, "SFaceAdapter", lambda *_: recognizer)
    return FaceProcessingEngine(ROOT / "models.json", ROOT / "models")


def test_pipeline_returns_only_valid_ephemeral_embedding(engine, adapters, bgr):
    detector, _ = adapters
    detector.detector.rows = [FACE_ROW]
    item = EvaluationImage(png(bgr), authorized_non_production=True)
    result = engine.process(item)
    assert result.code == ProcessingCode.OK and result.face_count == 1
    assert result.detection_ms >= 0 and result.embedding_ms >= 0
    assert result.embedding.shape == (128,) and result.embedding.dtype == np.float32
    assert np.isfinite(result.embedding).all() and np.linalg.norm(result.embedding) > 0
    assert not result.embedding.flags.writeable
    assert "embedding=" not in repr(result) and "data=" not in repr(item)


def test_unauthorized_input_never_reaches_preprocessing(engine, bgr, monkeypatch):
    monkeypatch.setattr(engine_module, "preprocess_image", lambda _: pytest.fail("unauthorized image decoded"))
    assert engine.process(EvaluationImage(bgr)).code == ProcessingCode.UNAUTHORIZED
    assert engine.process(EvaluationImage(bgr, authorized_non_production=1)).code == ProcessingCode.UNAUTHORIZED


def test_batch_preserves_order_and_isolates_per_image_failures(engine, adapters, bgr, monkeypatch):
    detector, recognizer = adapters
    rows = iter([[], None, [FACE_ROW, FACE_ROW], [FACE_ROW], [FACE_ROW]])
    vectors = iter([np.zeros(128), np.ones(128)])
    monkeypatch.setattr(detector.detector, "detect", lambda _: (1, next(rows)))
    monkeypatch.setattr(recognizer.recognizer, "feature", lambda _: next(vectors))
    item = EvaluationImage(bgr, authorized_non_production=True)
    results = engine.process_batch([EvaluationImage(bgr), EvaluationImage(b"broken", True), *([item] * 5)])
    assert [result.code for result in results] == [
        ProcessingCode.UNAUTHORIZED, ProcessingCode.INVALID_IMAGE, ProcessingCode.DETECTION_FAILED,
        ProcessingCode.NO_FACE, ProcessingCode.MULTIPLE_FACES, ProcessingCode.EMBEDDING_FAILED, ProcessingCode.OK,
    ]
    assert [result.face_count for result in results] == [None, None, None, 0, 2, 1, 1]
    assert all(result.embedding is None for result in results[:-1])
    for batch in ([], [item] * (MAX_BATCH_SIZE + 1), iter([item])):
        with pytest.raises(ValueError, match="^invalid_batch$"):
            engine.process_batch(batch)
    assert len(engine.process_batch([EvaluationImage(bgr)] * MAX_BATCH_SIZE)) == MAX_BATCH_SIZE


def test_engine_fails_closed_before_loading_models(monkeypatch):
    def blocked(**_):
        raise IsolationError("internal isolation details")

    monkeypatch.setattr(engine_module, "check_environment", blocked)
    monkeypatch.setattr(engine_module, "load_manifest", lambda _: pytest.fail("loaded models outside isolation"))
    with pytest.raises(EngineSetupError, match="^isolation_required$"):
        FaceProcessingEngine(ROOT / "models.json", ROOT / "models")


def test_invalid_model_manifest_is_reported_without_internal_details(tmp_path, monkeypatch):
    monkeypatch.setattr(engine_module, "check_environment", lambda **_: None)
    manifest = tmp_path / "models.json"
    manifest.write_bytes(b"\xff")
    with pytest.raises(EngineSetupError, match="^model_setup_failed$"):
        FaceProcessingEngine(manifest, tmp_path)


@pytest.mark.skipif(os.getenv("DDS_EVALUATION_ISOLATED") != "1", reason="requires the isolated evaluation container")
def test_real_models_process_synthetic_zero_one_and_two_face_images():
    engine = FaceProcessingEngine(ROOT / "models.json", ROOT / "models")
    # Decode this trusted fixture locally, then encode the resized test input
    # without the metadata that accompanies the generated original.
    portrait = cv2.imdecode(np.frombuffer(FIXTURE.read_bytes(), dtype=np.uint8), cv2.IMREAD_UNCHANGED)
    assert portrait is not None
    portrait = cv2.resize(portrait, (320, 320), interpolation=cv2.INTER_AREA)
    single = EvaluationImage(png(portrait), True)
    result = engine.process(single)
    assert result.code == ProcessingCode.OK
    assert result.face_count == 1 and result.embedding.shape == (128,)
    assert np.isfinite(result.embedding).all() and np.linalg.norm(result.embedding) > 0

    blank = EvaluationImage(np.zeros_like(portrait), True)
    double = EvaluationImage(np.concatenate([portrait, portrait], axis=1), True)
    results = engine.process_batch([blank, double, single])
    assert [r.code for r in results] == [ProcessingCode.NO_FACE, ProcessingCode.MULTIPLE_FACES, ProcessingCode.OK]
    assert [r.face_count for r in results] == [0, 2, 1]
    assert results[0].embedding is None and results[1].embedding is None
    assert SFaceAdapter.cosine_similarity(result.embedding, results[2].embedding) == pytest.approx(1.0)
