from __future__ import annotations

import json
import re
from pathlib import Path

from .artifacts import sha256_file
from .images import MAX_IMAGE_BYTES, ImageError, load_png


class DatasetError(ValueError):
    pass


_EXCLUSIONS = {"group_photo", "minor", "unclear_consent", "ineligible"}
_PSEUDONYMOUS_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")


def _dataset_file(root: Path, relative: Path, case_id: str, max_bytes: int) -> Path:
    candidate = root
    try:
        for component in relative.parts:
            candidate /= component
            if candidate.is_symlink() or candidate.is_junction():
                break
        else:
            if root in candidate.resolve().parents and candidate.is_file():
                if candidate.stat().st_size > max_bytes:
                    raise DatasetError(f"dataset input is oversized: {case_id}")
                return candidate
    except (OSError, RuntimeError):
        raise DatasetError(f"unreadable dataset input: {case_id}") from None
    raise DatasetError(f"dataset path is missing or contains a symlink: {case_id}")


def load_dataset(path: Path, root: Path, max_bytes: int = MAX_IMAGE_BYTES, *, synthetic_only: bool = False) -> list[dict]:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError, RecursionError):
        raise DatasetError("invalid dataset manifest JSON") from None
    if not isinstance(raw, dict) or not isinstance(raw.get("dataset_id"), str) or not _PSEUDONYMOUS_ID.fullmatch(raw["dataset_id"]):
        raise DatasetError("dataset_id is required")
    if raw.get("authorization") != "authorized" or raw.get("dataset_type") not in ("synthetic", "authorized_non_production"):
        raise DatasetError("dataset is not explicitly authorized non-production data")
    if synthetic_only and raw["dataset_type"] != "synthetic":
        raise DatasetError("smoke mode requires an authorized synthetic dataset")
    root = root.resolve()
    cases = raw.get("cases")
    if not isinstance(cases, list) or not cases:
        raise DatasetError("dataset requires cases")
    seen = set()
    validated = []
    for case in cases:
        if not isinstance(case, dict):
            raise DatasetError("dataset case must be an object")
        cid = case.get("id")
        if not isinstance(cid, str) or not _PSEUDONYMOUS_ID.fullmatch(cid) or cid in seen or any(x in cid.lower() for x in ("email", "phone", "visitor", "gallery")):
            raise DatasetError("invalid or identifying case id")
        seen.add(cid)
        if not isinstance(case.get("eligible"), bool):
            raise DatasetError(f"eligible must be a boolean for {cid}")
        exclusion = case.get("exclusion")
        if not case["eligible"] and (not isinstance(exclusion, str) or exclusion not in _EXCLUSIONS):
            raise DatasetError(f"invalid exclusion for {cid}")
        if not isinstance(case.get("path"), str):
            raise DatasetError(f"path is required for {cid}")
        if "expected_face_count" in case and (not isinstance(case["expected_face_count"], int) or isinstance(case["expected_face_count"], bool) or case["expected_face_count"] < 0):
            raise DatasetError(f"expected_face_count must be a non-negative integer: {cid}")
        if "labels" in case and not isinstance(case["labels"], dict):
            raise DatasetError(f"labels metadata must be an object: {cid}")
        rel = Path(case["path"])
        if rel.anchor or ".." in rel.parts or "\0" in case["path"]:
            raise DatasetError(f"unsafe dataset path for {cid}")
        if not case["eligible"]:
            # Excluded cases are metadata-only fixtures. Do not stat, hash, decode,
            # or otherwise open their image before exclusion is enforced.
            validated.append({**case, "_path": None})
            continue
        candidate = _dataset_file(root, rel, cid, max_bytes)
        checksum = case.get("sha256")
        if not isinstance(checksum, str) or len(checksum) != 64 or any(c not in "0123456789abcdefABCDEF" for c in checksum):
            raise DatasetError(f"eligible case requires a valid SHA256: {cid}")
        try:
            actual_checksum = sha256_file(candidate)
        except OSError:
            raise DatasetError(f"unreadable dataset input: {cid}") from None
        if actual_checksum != checksum.lower():
            raise DatasetError(f"dataset checksum mismatch: {cid}")
        expected = case.get("expected_face_count")
        if not isinstance(expected, int) or isinstance(expected, bool) or expected < 0:
            raise DatasetError(f"expected_face_count must be a non-negative integer: {cid}")
        if exclusion:
            raise DatasetError(f"eligible case has exclusion: {cid}")
        validated.append({**case, "_path": candidate})
    return validated


def validate_image(path: Path) -> None:
    try:
        load_png(path)
    except ImageError:
        raise DatasetError("invalid, corrupt or oversized image") from None

