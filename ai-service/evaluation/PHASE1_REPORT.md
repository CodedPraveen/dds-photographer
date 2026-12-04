# Phase 1 implementation report

Status: **Evaluation-only; production face search remains inactive.**

## Artifacts

- YuNet `2023mar`: downloaded from OpenCV Zoo commit `48b10fa505aeb51fbd127fc60a5c660040e823b7`; SHA-256 `8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4`.
- SFace `2021dec`: downloaded from the same pinned commit; SHA-256 `0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79`.
- Both files are non-pointer ONNX protobuf objects and are protected by the strict checksum/source gate.

## Verified locally

- Both OpenCV adapters initialized successfully.
- YuNet ran real inference on an authorized synthetic blank image: zero faces, confidence `0.0`, inference latency approximately `37.8 ms` on this machine.
- SFace ran real alignment/inference on a synthetic aligned crop: 128-dimensional finite, non-zero embedding; self cosine similarity approximately `1.0`.
- Model initialization latency: YuNet approximately `12.2 ms`; SFace approximately `74.6 ms`.
- Mocked and real-model evaluation tests pass locally.

## Remaining blocker

No authorized real face photograph is present in this repository. Therefore real YuNet positive face detection, real-photo SFace embedding, and zero/multiple-face image cases are not claimed complete. No customer or visitor photographs were used.

SFace training-data provenance and commercial/production licensing remain unresolved. The manifest is evaluation-approved only; it is not production approval.

Later roadmap phases were not started: no database, pgvector, FastAPI endpoint, Next.js integration, production activation, upload pipeline, or background processing was added.
