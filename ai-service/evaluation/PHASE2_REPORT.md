# Phase 2 implementation report

**Status** Evaluation Only. The full processing pipeline was verified in the existing isolated Docker environment with pinned models and synthetic images.

## Files

| Change | Files |
| --- | --- |
| Added | `engine.py`, `images.py`, `tests/test_engine.py`, `tests/fixtures/synthetic-portrait.png`, `PHASE2_REPORT.md` |
| Updated | `dataset.py`, `yunet.py`, `sface.py`, `tests/test_harness.py` |

## Processing architecture and contract

`FaceProcessingEngine(manifest, model_dir)` checks the evaluation environment before loading the manifest and adapters. Both adapters still use the Phase 1 approval, immutable source, checksum, and ONNX validation path. The engine rechecks isolation for each public invocation. Use one instance to reuse both CPU models. A lock serializes the calls to the stateful OpenCV adapters.

1. `process(EvaluationImage(data, authorized_non_production=True))` requires an explicit per-image authorization assertion before decoding. The caller is responsible for confirming that the image is authorized for non-production evaluation. The assertion is separate from gallery-entry consent.
2. Preprocessing accepts a decoded `numpy.ndarray` of shape `(height, width, 3)` in `uint8` BGR order or bytes containing an 8-bit, non-interlaced RGB PNG with only `IHDR`, `IDAT`, and `IEND` chunks. Both dimensions must be positive, each at most 4,096 pixels, with at most 4,000,000 pixels total. Encoded input is limited to 25 MiB and 4,096 PNG chunks. The validator checks dimensions before decode and rejects corrupt checksums, truncated or extra compressed data, and invalid scanlines. Decoded arrays are made contiguous without changing their channels or data type. JPEG bytes, paths, grayscale, alpha, other bit depths, and metadata-bearing PNG bytes are outside the engine's input contract. The existing CLI retains its file-based loading path.
3. YuNet returns its bounding box, five landmark pairs, and confidence per face, along with detection latency. It rejects malformed shapes, non-finite values, nonpositive box sizes, and confidence outside `[0, 1]`. Only exactly one detection proceeds to SFace.
4. SFace rejects invalid or degenerate landmarks, uses OpenCV `alignCrop` with the five YuNet landmarks, and validates the feature as exactly 128 finite `float32` values with a nonzero norm. Cosine similarity validates vector shape and numeric data, handles extreme finite magnitudes, and returns a value in `[-1, 1]`.

`ProcessingResult` has a code, a face count after successful detection, and detection and embedding timings in milliseconds when available. Only `ok` results contain a read-only, in-memory `embedding`. The engine does not write images or embeddings, return landmarks, or log biometric values. The embedding is omitted from the result representation. Evaluation callers should handle it directly in memory and avoid serializing the result object.

| Result code | Meaning |
| --- | --- |
| `ok` | Exactly one face yielded a valid embedding. |
| `unauthorized` | The item has no explicit authorization assertion. |
| `invalid_image` | The image could not be validated or decoded. |
| `no_face` | YuNet returned zero faces. |
| `multiple_faces` | YuNet returned more than one face. |
| `detection_failed` | YuNet failed or returned invalid output. |
| `embedding_failed` | Alignment, feature extraction, or result validation failed. |

`process_batch(items)` accepts a list or tuple of 1–16 items and returns results in input order. Per-item failures leave later items eligible for processing. An invalid batch raises `ValueError("invalid_batch")` before processing. Setup or isolation failures raise `EngineSetupError` with `model_setup_failed` or `isolation_required`.

## Verification

- The Docker isolation check passed, and `verify-models` verified both pinned files. The Docker run used a read-only root and evaluation mount, network disabled, all capabilities dropped, and no new privileges.
- All 133 tests passed inside Docker. The Windows host run passed 132 tests and skipped the integration test that requires the isolated container.
- The suite covers image validation and corruption, detector shape and numeric validation, face counts, invalid alignment, feature dimension and numeric checks, cosine edge cases, authorization, batch limits, and per-item failure isolation. Phase 1 tests continue to run. The existing OpenCV mocks now supply plausible landmark rows and 128-element features.
- The real-model test uses a fictional portrait resized to 320×320 and encoded without metadata. It uses a blank image for the zero-face case and a side-by-side duplicate for the two-face case. The real adapters returned `no_face`, `ok`, and `multiple_faces` for zero, one, and two faces respectively. The one-face result held a finite, nonzero 128-dimensional embedding and repeat inference had cosine similarity approximately 1. The other results had no embedding.

From the repository root, reproduce the isolated suite with Docker:

```sh
docker build -f ai-service/evaluation/Dockerfile -t dds-face-eval:phase2 ai-service
docker run --rm --network none --read-only --cap-drop=ALL \
  --security-opt no-new-privileges --cpus=2 --memory=2g \
  --tmpfs /tmp:rw,noexec,nosuid,size=128m \
  --mount "type=bind,source=$PWD/ai-service/evaluation,target=/evaluation/evaluation,readonly" \
  dds-face-eval:phase2 python -m pytest evaluation/tests -q -p no:cacheprovider
```

### Observed CPU performance

Docker Desktop Linux, Python 3.12.16, OpenCV 4.10.0, and two OpenCV threads for the benchmark. The warm measurements use 15 runs of the 320×320 PNG after one warm-up. These timings describe this machine and fixture.

| Measurement | Median | p95 |
| --- | ---: | ---: |
| YuNet detection | 4.45 ms | 5.57 ms |
| SFace alignment, feature and validation | 13.63 ms | 17.31 ms |
| Single-image processing including isolation check and preprocessing | 21.93 ms | 25.73 ms |

Engine initialization took 1,308.24 ms including isolation, artifact checks, and model loading. The adapter timers measured 8.81 ms for YuNet and 930.65 ms for SFace. The single three-image batch of blank, two-face, and one-face cases took 45.46 ms.

## Defects fixed and limitations

- Fixed unchecked YuNet model output, malformed or degenerate alignment inputs, variable-length SFace outputs, and cosine overflow and underflow. The PNG validator verifies the bounded compressed pixel stream before OpenCV decoding.
- This verification uses a synthetic fixture. Authorized real photographs are still needed to assess detection and matching performance across pose, lighting, camera conditions, and subjects. The repeat-image score checks numerical consistency. Recognition accuracy, false-match rates, and any production similarity threshold require separate validation.
- SFace training-data provenance and commercial or production approval remain open. See [SFace compliance](SFACE_COMPLIANCE.md).
- Phases 3–5 were not started. This change adds no database or pgvector work, HTTP endpoints, Next.js integration, upload integration, persistent embeddings, or production activation.

## Synthetic fixture provenance

`tests/fixtures/synthetic-portrait.png` was generated with built-in ImageGen. It has SHA-256 `e7d9b4be080b1c215c25f2f8e8419f532e7e426ec3f2284a610969e77043460d`.

> Use case: photorealistic-natural. Generate a synthetic software test fixture: a square, evenly lit, photographic head-and-shoulders portrait of one entirely fictional adult invented for this image, facing the camera directly. Both eyes, nose, and mouth are clearly visible; face occupies about half the image height, centered with space around the head. Plain neutral background. No glasses, other people, text, borders, or reference to any real person.
