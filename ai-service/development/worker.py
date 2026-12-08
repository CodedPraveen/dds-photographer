from __future__ import annotations

import hashlib
from pathlib import Path
from threading import Lock

from evaluation.artifacts import load_manifest
from evaluation.sface import SFaceAdapter
from evaluation.yunet import YuNetAdapter, YuNetError
from evaluation.face_algorithms import decode_and_preprocess, detect_faces, generate_embedding
from evaluation.images import ImageError

from .store import DevelopmentStore


class DevelopmentFaceWorker:
    """Development-only media worker; it has no evaluation database dependency."""

    def __init__(self, manifest: Path, model_dir: Path, store=None):
        artifacts = load_manifest(manifest)
        self.detector = YuNetAdapter(artifacts["yunet"], model_dir)
        self.model = artifacts["sface"]
        self.recognizer = SFaceAdapter(self.model, model_dir)
        self.store = store or DevelopmentStore()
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
                rows, _ = detect_faces(self.detector, prepared)
                faces = []
                for index, row in enumerate(rows if rows is not None else []):
                    embedding, _ = generate_embedding(self.recognizer, prepared, row)
                    if embedding is not None:
                        faces.append(type("DevelopmentFace", (), {"face_index": index, "detection": tuple(map(float, row)), "embedding": embedding})())
            self.store.store_faces(gallery_id, media_id, revision, faces, (self.model.id, self.model.version))
            return {"gallery_id": gallery_id, "media_id": media_id, "revision": revision, "face_count": len(faces), "model_id": self.model.id, "model_version": self.model.version, "status": "succeeded" if faces else "partial"}
        except (ImageError, YuNetError, ValueError, RuntimeError):
            self.store.mark_failed(gallery_id, media_id, revision, "processing_failed")
            raise
