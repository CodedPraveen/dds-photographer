"""Validate reviewed face labels and associate them with current detections."""

from collections import Counter, defaultdict
from dataclasses import dataclass
from math import isfinite

from .dataset import DatasetError, load_dataset
from .images import MAX_IMAGE_EDGE


DEFAULT_MIN_IOU = 0.55


@dataclass(frozen=True)
class FaceAnnotation:
    subject: str
    bbox: tuple[float, float, float, float]


class AnnotationMismatch(ValueError):
    pass


def _id(value):
    return isinstance(value, str) and bool(value.strip()) and value == value.strip()


def parse_face_annotations(raw_faces, expected_count):
    if not isinstance(raw_faces, list) or len(raw_faces) != expected_count:
        raise DatasetError("explicit face annotations must match expected_face_count")
    annotations = []
    boxes = set()
    for raw in raw_faces:
        if not isinstance(raw, dict) or not _id(raw.get("subject")):
            raise DatasetError("face annotation requires a subject label")
        box = raw.get("bbox")
        if (
            not isinstance(box, list) or len(box) != 4
            or any(type(value) not in (int, float) or not 0 <= value <= MAX_IMAGE_EDGE for value in box)
            or min(box[2:]) <= 0
            or box[0] + box[2] > MAX_IMAGE_EDGE or box[1] + box[3] > MAX_IMAGE_EDGE
        ):
            raise DatasetError("face annotation requires a finite pixel box with positive area")
        bbox = tuple(box)
        if bbox in boxes:
            raise DatasetError("duplicate annotation box")
        boxes.add(bbox)
        annotations.append(FaceAnnotation(raw["subject"], bbox))
    return tuple(annotations)


def _track(group, identifier, value, error):
    if group.setdefault(identifier, value) != value:
        raise DatasetError(error)


def pair_coverage(cases):
    faces_by_gallery = defaultdict(Counter)
    probes = []
    for case in cases:
        labels = case["labels"]
        if labels["role"] == "media":
            faces_by_gallery[labels["gallery_id"]].update(face.subject for face in case["_annotations"])
        else:
            probes.append((labels["gallery_id"], case["_annotations"][0].subject))
    genuine = impostor = 0
    for gallery, subject in probes:
        faces = faces_by_gallery[gallery]
        genuine += faces[subject]
        impostor += faces.total() - faces[subject]
    return {"genuine": genuine, "impostor": impostor}


def labelled_cases(manifest, root, *, smoke=False):
    return validate_labelled_cases(load_dataset(manifest, root, synthetic_only=smoke), smoke=smoke)


def validate_labelled_cases(cases, *, smoke=False, required_split="evaluation"):
    subjects_by_split, hashes_by_split, captures_by_split = {}, {}, {}
    roles_by_hash, roles_by_capture = {}, {}
    seen_media, seen_hashes = set(), set()
    splits = defaultdict(list)
    annotated = []
    for entry in cases:
        if not entry["eligible"]:
            continue
        case = entry.copy()
        labels = case.get("labels", {})
        split, role = labels.get("split"), labels.get("role")
        gallery, capture = labels.get("gallery_id"), labels.get("capture_id")
        conditions = labels.get("conditions", [])
        if (
            split not in ("calibration", "evaluation") or role not in ("probe", "media")
            or not _id(gallery) or not gallery.startswith("synthetic-")
            or not isinstance(conditions, list) or any(not _id(condition) for condition in conditions)
            or "subjects" in labels
        ):
            raise DatasetError("invalid evaluation labels")
        if not _id(capture):
            raise DatasetError("capture provenance is required")
        if labels.get("annotations_verified") is not True:
            raise DatasetError("manual face annotation verification is required")
        annotations = parse_face_annotations(labels.get("faces"), case["expected_face_count"])
        if role == "probe" and len(annotations) != 1:
            raise DatasetError("a probe requires exactly one annotated face")
        if role == "media":
            media_id = labels.get("media_id")
            if not _id(media_id) or not media_id.startswith("synthetic-"):
                raise DatasetError("a gallery image requires a synthetic media ID")
            key = (split, gallery, media_id)
            if key in seen_media:
                raise DatasetError("duplicate scoped media ID")
            seen_media.add(key)
        digest = case["sha256"].lower()
        for annotation in annotations:
            _track(subjects_by_split, annotation.subject, split, "subject identity crosses splits")
        _track(hashes_by_split, digest, split, "image checksum crosses splits")
        _track(captures_by_split, capture, split, "capture crosses splits")
        _track(roles_by_hash, digest, role, "image checksum shared by probe and gallery")
        if not smoke:
            _track(roles_by_capture, capture, role, "capture shared by probe and gallery")
            if digest in seen_hashes:
                raise DatasetError("duplicate image checksum")
            seen_hashes.add(digest)
        case["_annotations"] = annotations
        splits[split].append(case)
        annotated.append(case)
    if not splits.get(required_split):
        raise DatasetError(f"a {required_split} split is required")
    if not smoke:
        for split, members in splits.items():
            subject_count = len({face.subject for case in members for face in case["_annotations"]})
            if subject_count < 2 or not all(pair_coverage(members).values()):
                raise DatasetError(f"{split} requires multiple identities and genuine and impostor pair coverage")
    return annotated


def validate_min_iou(value):
    if not isfinite(value) or not 0 < value <= 1:
        raise ValueError("annotation IoU tolerance must be greater than 0 and at most 1")


def box_iou(left, right):
    x, y, w, h = left
    a, b, c, d = right
    overlap_width = max(0, min(x + w, a + c) - max(x, a))
    overlap_height = max(0, min(y + h, b + d) - max(y, b))
    intersection = overlap_width * overlap_height
    return intersection / (w * h + c * d - intersection)


def associate_faces(annotations, scan, min_iou):
    """Require exactly one qualifying detection per annotation and vice versa."""
    validate_min_iou(min_iou)
    if scan.face_count != len(annotations) or len(scan.faces) != len(annotations):
        raise AnnotationMismatch("face_count_mismatch")
    if len({face.face_index for face in scan.faces}) != len(scan.faces):
        raise AnnotationMismatch("duplicate_detection")
    used = set()
    matches = []
    for annotation in annotations:
        candidates = [face for face in scan.faces if box_iou(annotation.bbox, face.detection[:4]) >= min_iou]
        if not candidates:
            raise AnnotationMismatch("missing_match")
        if len(candidates) != 1 or candidates[0].face_index in used:
            raise AnnotationMismatch("ambiguous_match")
        face, = candidates
        used.add(face.face_index)
        matches.append((annotation.subject, face))
    return tuple(matches)
