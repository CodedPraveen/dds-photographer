# SFace Evaluation Compliance Record

Status: **Evaluation-only; model artifacts verified. Production approval is not granted.**

## Software package

The evaluation harness uses the CPU-only `opencv-contrib-python-headless` package
specified in `evaluation/requirements.txt`. Its package and OpenCV distribution
license must be reviewed separately from the ONNX model-weight license.

## Model artifacts

- OpenCV Zoo commit: `48b10fa505aeb51fbd127fc60a5c660040e823b7`.
- `face_detection_yunet_2023mar.onnx`: `8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4`; source path `models/face_detection_yunet`; declared license MIT.
- `face_recognition_sface_2021dec.onnx`: `0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79`; source path `models/face_recognition_sface`; declared license Apache-2.0.
- Both files were downloaded through the pinned commit's Git LFS media endpoint, checked for non-pointer ONNX protobuf content, and SHA-256 verified.
- The official license texts are preserved in `evaluation/licenses/YUNET-MIT.txt` and `evaluation/licenses/SFACE-APACHE-2.0.txt`.
- Model-weight licensing: Apache-2.0 is declared in the model directory, but exact pretrained-weight scope, training-data provenance, commercial-use rights, and redistribution conditions remain unresolved.
- Training-data provenance for SFace remains unresolved and is not inferred from the Apache-2.0 declaration.
- Commercial-use approval: **Not approved**.
- Manifest fields: `approval: APPROVED_FOR_EVALUATION` and `production_authorized: false` for each artifact. Evaluation manifests reject attempts to grant production authorization.

This record is not legal advice and does not constitute production or commercial legal approval. Face-search activation remains blocked pending separate privacy, licensing, provenance, and production security approval.
