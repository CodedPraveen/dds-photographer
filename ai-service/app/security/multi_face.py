"""Synthetic-friendly per-detection authorization gate for photo indexing."""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from enum import StrEnum


class FaceAuthorization(StrEnum):
    AUTHORIZED = "authorized"
    UNKNOWN = "unknown"
    UNAUTHORIZED = "unauthorized"
    MINOR = "minor"
    PENDING = "pending"


class FaceOutcomeCode(StrEnum):
    PROCESSED = "processed"
    UNKNOWN = "unknown_face"
    UNAUTHORIZED = "unauthorized_face"
    MINOR = "minor_excluded"
    PENDING = "authorization_pending"
    FAILED = "processing_failed"


@dataclass(frozen=True)
class FaceOutcome:
    detection_id: str
    code: FaceOutcomeCode


def process_authorized_detections(
    detection_ids: Iterable[str],
    decisions: Mapping[str, FaceAuthorization],
    process_one: Callable[[str], object],
) -> tuple[FaceOutcome, ...]:
    """Call processing only for individually authorized adult detections.

    Unknown/missing decisions and minors fail closed. The processor result is
    intentionally discarded; callers must persist through a separate fenced
    operation and must not serialize embeddings into this contract's result.
    """
    ids = tuple(detection_ids)
    if any(not isinstance(item, str) or not item for item in ids) or len(set(ids)) != len(ids):
        raise ValueError("invalid_detections")

    outcomes = []
    for detection_id in ids:
        decision = decisions.get(detection_id, FaceAuthorization.UNKNOWN)
        if not isinstance(decision, FaceAuthorization):
            decision = FaceAuthorization.UNKNOWN
        if decision is FaceAuthorization.UNKNOWN:
            outcomes.append(FaceOutcome(detection_id, FaceOutcomeCode.UNKNOWN))
        elif decision is FaceAuthorization.UNAUTHORIZED:
            outcomes.append(FaceOutcome(detection_id, FaceOutcomeCode.UNAUTHORIZED))
        elif decision is FaceAuthorization.MINOR:
            outcomes.append(FaceOutcome(detection_id, FaceOutcomeCode.MINOR))
        elif decision is FaceAuthorization.PENDING:
            outcomes.append(FaceOutcome(detection_id, FaceOutcomeCode.PENDING))
        else:
            try:
                process_one(detection_id)
            except Exception:
                outcomes.append(FaceOutcome(detection_id, FaceOutcomeCode.FAILED))
            else:
                outcomes.append(FaceOutcome(detection_id, FaceOutcomeCode.PROCESSED))
    return tuple(outcomes)
