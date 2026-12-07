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
    for name, role, pixels, conditions, count in (
        ("probe", "probe", portrait, ["frontal", "baseline", "320px"], 1),
        ("dim", "media", dim, ["frontal", "dim", "320px"], 1),
        ("small", "media", small, ["frontal", "240px"], 1),
        ("group", "media", np.concatenate([portrait, dim], axis=1), ["multi_face", "composite"], 2),
    ):
        ok, encoded = cv2.imencode(".png", pixels)
        if not ok:
            raise RuntimeError("synthetic fixture encoding failed")
        data = encoded.tobytes()
        path = root / f"{name}.png"
        path.write_bytes(data)
        cases.append({
            "id": name, "eligible": True, "path": path.name,
            "sha256": hashlib.sha256(data).hexdigest(), "expected_face_count": count,
            "labels": {"split": "evaluation", "role": role, "gallery_id": "synthetic-smoke",
                       "media_id": f"synthetic-{name}", "subjects": ["synthetic-subject"] * count,
                       "conditions": conditions},
        })
    (root / "manifest.json").write_text(json.dumps(
        {"dataset_id": "synthetic-smoke", "authorization": "authorized", "dataset_type": "synthetic", "cases": cases},
        indent=2,
    ), encoding="utf-8")


if __name__ == "__main__":
    main()
