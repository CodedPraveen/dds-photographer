from __future__ import annotations

import hashlib
import logging
from pathlib import Path
from threading import Lock

from evaluation.artifacts import load_manifest
from evaluation.sface import SFaceAdapter
from evaluation.yunet import DetectionConfig, YuNetAdapter, YuNetError
from evaluation.face_algorithms import decode_and_preprocess, generate_embedding
from evaluation.images import ImageError

from .store import DevelopmentStore


logger = logging.getLogger(__name__)


class DevelopmentFaceWorker:
    """Development-only media worker; it has no evaluation database dependency."""

    def __init__(self, manifest: Path, model_dir: Path, store=None, detection_config=None):
        artifacts = load_manifest(manifest)
        self.detector = YuNetAdapter(artifacts["yunet"], model_dir)
        self.model = artifacts["sface"]
        self.recognizer = SFaceAdapter(self.model, model_dir)
        self.store = store or DevelopmentStore()
        self.detection_config = detection_config or DetectionConfig()
        # YuNet changes its input size for each image. Search and indexing share the models.
        self.inference_lock = Lock()

    def process(self, gallery_id, media_id, revision, *, participant_id):
        image, checksum = self.store.claim_media(gallery_id, media_id, revision)
        if hashlib.sha256(image).hexdigest() != checksum:
            self.store.mark_failed(gallery_id, media_id, revision, "checksum_mismatch")
            raise ValueError("media checksum mismatch")
        try:
            prepared = decode_and_preprocess(image)
            with self.inference_lock:
                rows, diagnostics = self.detector.detect_multi_scale(prepared, self.detection_config)
                logger.info("development media detection diagnostics: %s", diagnostics)
                faces = []
                embedding_failures = []
                for index, row in enumerate(rows if rows is not None else []):
                    try:
                        embedding, _ = generate_embedding(self.recognizer, prepared, row)
                    except Exception:
                        embedding = None
                    if embedding is not None:
                        faces.append(type("DevelopmentFace", (), {"face_index": index, "detection": tuple(map(float, row)), "embedding": embedding})())
                    else:
                        embedding_failures.append({"face_index": index, "error_code": "invalid_or_failed_embedding"})
                diagnostics["embedding_attempts"] = 0 if rows is None else len(rows)
                diagnostics["embedding_successes"] = len(faces)
                diagnostics["embedding_failures"] = embedding_failures
            status = "failed" if embedding_failures else ("succeeded" if faces else "partial")
            self.store.store_faces(gallery_id, media_id, revision, faces, (self.model.id, self.model.version), status=status)
            return {"gallery_id": gallery_id, "media_id": media_id, "revision": revision, "face_count": len(faces), "model_id": self.model.id, "model_version": self.model.version, "detection": diagnostics, "status": status}
        except YuNetError as error:
            logger.warning(
                "development media detector exception: image_width=%d image_height=%d error_type=%s",
                prepared.shape[1], prepared.shape[0], type(error).__name__,
            )
            self.store.mark_failed(gallery_id, media_id, revision, "processing_failed")
            raise
        except (ImageError, ValueError, RuntimeError):
            self.store.mark_failed(gallery_id, media_id, revision, "processing_failed")
            raise
