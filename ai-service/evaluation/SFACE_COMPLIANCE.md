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
- **Exact weights and training data — still open.** The pinned release identifies a MobileFaceNet model trained with the SFace loss and credits the ONNX conversion. It does not identify which training data, data versions, or checkpoint produced the pinned SHA-256. Track the request for confirmation against this exact artifact. [Pinned model documentation](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/face_recognition_sface/README.md), [OpenCV Zoo issue #313](https://github.com/opencv/opencv_zoo/issues/313)
- **Commercial use and redistribution — still open.** Obtain documented evidence of the grant covering the exact weights and confirm any upstream training-data or checkpoint restrictions for the intended use and distribution. If Apache-2.0 applies, preserve its license and applicable attribution or NOTICE, and identify modifications when applicable. Review the rights and obligations for the application, container, model weights, and dependencies before distribution. [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
- Commercial-use approval: **Not approved**.
- Manifest fields: `approval: APPROVED_FOR_EVALUATION` and `production_authorized: false` for each artifact. Evaluation manifests reject attempts to grant production authorization.

Production requires separate owner approval following documented rights and provenance review, purpose-specific privacy and consent approval, and production security and accuracy review using authorized real photos.
