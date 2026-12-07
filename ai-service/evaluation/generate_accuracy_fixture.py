"""Generate a one-identity smoke dataset from the bundled synthetic portrait."""

import argparse
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    root = args.destination
    root.mkdir(parents=True, exist_ok=True)
    source = Path(__file__).parent / "tests" / "fixtures" / "synthetic-portrait.png"
    portrait = cv2.resize(cv2.imread(str(source)), (320, 320), interpolation=cv2.INTER_AREA)
    dim = cv2.convertScaleAbs(portrait, alpha=.7, beta=4)
    small = cv2.resize(portrait, (240, 240), interpolation=cv2.INTER_AREA)
    cases = []
    # Fixed, reviewed boxes for these exact transforms. Re-running the detector
    # must verify them against the image rather than regenerate the annotations.
    for name, role, pixels, conditions, boxes in (
        ("probe", "probe", portrait, ["frontal", "baseline", "320px"], [[104, 74, 114, 156]]),
        ("dim", "media", dim, ["frontal", "dim", "320px"], [[105, 74, 112, 156]]),
        ("small", "media", small, ["frontal", "240px"], [[77, 55, 89, 116]]),
        ("group", "media", np.concatenate([portrait, dim], axis=1), ["multi_face", "composite"],
         [[425, 74, 112, 156], [105, 74, 114, 156]]),
    ):
        ok, encoded = cv2.imencode(".png", pixels)
        if not ok:
            raise RuntimeError("synthetic fixture encoding failed")
        data = encoded.tobytes()
        path = root / f"{name}.png"
        path.write_bytes(data)
        cases.append({
            "id": name, "eligible": True, "path": path.name,
            "sha256": hashlib.sha256(data).hexdigest(), "expected_face_count": len(boxes),
            "labels": {"split": "evaluation", "role": role, "gallery_id": "synthetic-smoke",
                       "media_id": f"synthetic-{name}", "capture_id": "bundled-portrait-source",
                       "annotations_verified": True,
                       "faces": [{"subject": "synthetic-subject", "bbox": box} for box in boxes],
                       "conditions": conditions},
        })
    (root / "manifest.json").write_text(json.dumps(
        {"dataset_id": "synthetic-smoke", "authorization": "authorized", "dataset_type": "synthetic", "cases": cases},
        indent=2,
    ), encoding="utf-8")


if __name__ == "__main__":
    main()
