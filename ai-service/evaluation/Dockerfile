FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016

WORKDIR /evaluation
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DDS_EVALUATION_ISOLATED=1

COPY evaluation/requirements.txt evaluation/requirements.lock ./
RUN python -m pip install --no-cache-dir --require-hashes --only-binary=:all: -r requirements.lock

COPY evaluation/*.py evaluation/models.json ./evaluation/
COPY evaluation/models/face_detection_yunet_2023mar.onnx evaluation/models/face_recognition_sface_2021dec.onnx ./evaluation/models/
COPY evaluation/licenses/YUNET-MIT.txt evaluation/licenses/SFACE-APACHE-2.0.txt ./evaluation/licenses/
COPY evaluation/migrations/*.sql ./evaluation/migrations/
COPY evaluation/tests/*.py ./evaluation/tests/
COPY evaluation/tests/fixtures/synthetic-portrait.png ./evaluation/tests/fixtures/

RUN useradd --create-home evaluator \
    && mkdir -p /evaluation/models /evaluation/dataset
USER evaluator

# No EXPOSE and no CMD. Select the offline CLI or the loopback-only
# evaluation API explicitly with python -m evaluation.api.
# Recommended runtime flags:
# docker run --rm --network none --read-only --cap-drop=ALL --security-opt no-new-privileges \
#   --cpus=2 --memory=2g \
#   --tmpfs /tmp:rw,noexec,nosuid,size=512m \
#   -v ./models:/evaluation/models:ro -v ./dataset:/evaluation/dataset:ro \
#   dds-face-eval python -m evaluation.cli check-env

