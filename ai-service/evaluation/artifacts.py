from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass
from pathlib import Path


class ArtifactError(ValueError):
    pass


_FULL_COMMIT = re.compile(r"@[0-9a-fA-F]{40}(?:$|[/#])")
EVALUATION_APPROVED = "APPROVED_FOR_EVALUATION"


@dataclass(frozen=True)
class Artifact:
    id: str
    path: Path
    version: str
    source: str
    license: str
    sha256: str
    approval: str
    production_authorized: bool = False


def load_manifest(path: Path) -> dict[str, Artifact]:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, ValueError, RecursionError):
        raise ArtifactError("invalid model manifest JSON") from None
    if not isinstance(raw, dict):
        raise ArtifactError("model manifest must be an object")
    models = raw.get("models")
    if not isinstance(models, list):
        raise ArtifactError("model manifest requires a models array")
    result = {}
    for item in models:
        if not isinstance(item, dict):
            raise ArtifactError("invalid model manifest entry")
        try:
            required = ("id", "version", "source", "license", "sha256", "approval")
            if any(not isinstance(item.get(field), str) for field in required):
                raise ArtifactError("invalid model manifest entry")
            artifact_path = item.get("path")
            if artifact_path is None:
                artifact_path = item["artifact"]
            if not isinstance(artifact_path, str):
                raise ArtifactError("invalid model manifest entry")
            artifact = Artifact(
                id=item["id"], path=Path(artifact_path),
                version=item["version"], source=item["source"],
                license=item["license"], sha256=item["sha256"].lower(),
                approval=item["approval"], production_authorized=item.get("production_authorized", False),
            )
        except (KeyError, TypeError, AttributeError) as exc:
            raise ArtifactError("invalid model manifest entry") from exc
        if artifact.id in result:
            raise ArtifactError(f"duplicate model id: {artifact.id}")
        if not artifact.id or not artifact.version or not artifact.source or not artifact.license:
            raise ArtifactError(f"incomplete model metadata for {artifact.id}")
        if artifact.production_authorized is not False:
            raise ArtifactError("evaluation manifests cannot grant production authorization")
        if artifact.approval == EVALUATION_APPROVED:
            require_evaluation_approval(artifact)
        elif artifact.approval not in {"BLOCKED_UNVERIFIED_ARTIFACT", "BLOCKED_LICENSING_PROVENANCE"}:
            raise ArtifactError(f"unknown approval state for {artifact.id}")
        result[artifact.id] = artifact
    return result


def sha256_file(path: Path, chunk_size: int = 1024 * 1024) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(chunk_size), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_artifact(artifact: Artifact, model_dir: Path) -> Path:
    require_evaluation_approval(artifact)
    try:
        root = model_dir.resolve()
        path = (root / artifact.path).resolve()
    except (OSError, RuntimeError, ValueError):
        raise ArtifactError(f"unreadable model artifact path: {artifact.id}") from None
    if root not in path.parents or not path.is_file():
        raise ArtifactError(f"missing model artifact: {artifact.id}")
    try:
        with path.open("rb") as stream:
            prefix = stream.read(512)
        checksum = sha256_file(path)
    except OSError:
        raise ArtifactError(f"unreadable model artifact: {artifact.id}") from None
    if prefix.startswith(b"version https://git-lfs.github.com/spec/v1"):
        raise ArtifactError(f"artifact is a Git LFS pointer, not an ONNX object: {artifact.id}")
    if checksum != artifact.sha256:
        raise ArtifactError(f"checksum mismatch: {artifact.id}")
    # Use real OpenCV here independently of any injected adapter backend.
    try:
        import cv2

        network = cv2.dnn.readNetFromONNX(str(path))
        if network.empty():
            raise ArtifactError(f"empty ONNX network: {artifact.id}")
    except ImportError:
        raise ArtifactError("OpenCV evaluation dependency is not installed") from None
    except cv2.error:
        raise ArtifactError(f"invalid ONNX model: {artifact.id}") from None
    return path


def require_evaluation_approval(artifact: Artifact) -> None:
    if artifact.approval != EVALUATION_APPROVED or artifact.production_authorized is not False:
        raise ArtifactError(f"{artifact.id} is not approved for evaluation")
    if len(artifact.sha256) != 64 or any(c not in "0123456789abcdef" for c in artifact.sha256):
        raise ArtifactError(f"approved artifact has invalid checksum: {artifact.id}")
    if not _FULL_COMMIT.search(artifact.source):
        raise ArtifactError(f"approved artifact requires a pinned full Git commit SHA: {artifact.id}")


def verify_status(artifact: Artifact, model_dir: Path) -> dict:
    if artifact.approval != EVALUATION_APPROVED or artifact.production_authorized is not False:
        return {"id": artifact.id, "status": "blocked", "approval": artifact.approval}
    path = verify_artifact(artifact, model_dir)
    return {"id": artifact.id, "status": "verified", "approval": artifact.approval,
            "production_authorized": artifact.production_authorized, "path": str(path)}

