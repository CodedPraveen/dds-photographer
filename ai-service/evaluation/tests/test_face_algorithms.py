import numpy as np
import pytest

from evaluation.face_algorithms import cosine_similarity, decode_and_preprocess, generate_embedding


def test_cosine_similarity_matches_reference_calculation():
    left = np.array([1.0, 2.0, 3.0])
    right = np.array([3.0, 2.0, 1.0])
    expected = float(np.dot(left, right) / (np.linalg.norm(left) * np.linalg.norm(right)))
    assert cosine_similarity(left, right) == pytest.approx(expected)


def test_cosine_similarity_rejects_invalid_vectors():
    with pytest.raises(ValueError, match="shape"):
        cosine_similarity([1, 2], [1])
    with pytest.raises(ValueError, match="non-zero"):
        cosine_similarity([0, 0], [1, 0])


def test_embedding_helper_preserves_recognizer_output_and_timing():
    class Recognizer:
        def extract_embedding(self, image, detection):
            return np.array([1.0, 0.0, 0.0])

    embedding, elapsed = generate_embedding(Recognizer(), np.zeros((2, 2, 3), dtype=np.uint8), [1])
    assert np.array_equal(embedding, np.array([1.0, 0.0, 0.0]))
    assert not embedding.flags.writeable
    assert elapsed >= 0


def test_preprocess_helper_uses_existing_image_contract():
    with pytest.raises(Exception):
        decode_and_preprocess(b"not-an-image")
