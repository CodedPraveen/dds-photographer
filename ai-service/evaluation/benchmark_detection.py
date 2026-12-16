"""Compare YuNet detection strategies on the same evaluation image set.

This benchmark reports measured detector behavior only. Recall, precision and
face-size accuracy require a reviewed annotation manifest and remain null when
annotations are not supplied.
"""

from __future__ import annotations

import argparse
import json
import platform
import statistics
import time
from pathlib import Path

from .artifacts import load_manifest
from .face_algorithms import decode_and_preprocess
from .yunet import DetectionConfig, YuNetAdapter, YuNetError


STRATEGIES = ("original", "pyramid", "tiled", "combined")


def summarize(values):
    return {
        "count": len(values),
        "mean_ms": statistics.fmean(values) if values else None,
        "p50_ms": statistics.median(values) if values else None,
        "max_ms": max(values) if values else None,
    }


def benchmark(paths, manifest, model_dir, *, annotation_manifest=None):
    detector = YuNetAdapter(load_manifest(manifest)["yunet"], model_dir)
    results = {}
    for strategy in STRATEGIES:
        rows = []
        latencies = []
        errors = {}
        for path in paths:
            try:
                image = decode_and_preprocess(path.read_bytes())
                started = time.perf_counter()
                if strategy == "original":
                    detections, latency, diagnostics = detector.detect_faces_with_diagnostics(image)
                    diagnostics = {**diagnostics, "strategy": strategy, "scales_processed": 1, "tiles_processed": 0,
                                   "final_detection_count": 0 if detections is None else len(detections), "duplicates_removed": 0}
                else:
                    detections, diagnostics = detector.detect_multi_scale(image, DetectionConfig(strategy=strategy))
                elapsed = (time.perf_counter() - started) * 1000
                latencies.append(float(elapsed))
                rows.append({"path": str(path), "detections": 0 if detections is None else len(detections),
                             "raw_detections": diagnostics.get("raw_detection_count", 0),
                             "duplicates_removed": diagnostics.get("duplicates_removed", 0),
                             "tiles_processed": diagnostics.get("tiles_processed", 0),
                             "scales_processed": diagnostics.get("scales_processed", 1)})
            except (OSError, ValueError, YuNetError) as error:
                errors[type(error).__name__] = errors.get(type(error).__name__, 0) + 1
        results[strategy] = {"images": rows, "latency": summarize(latencies), "errors": errors,
                             "total_detections": sum(row["detections"] for row in rows),
                             "total_duplicates_removed": sum(row["duplicates_removed"] for row in rows)}
    return {
        "model": {"id": "yunet", "version": "2023mar"},
        "strategies": results,
        "accuracy": {"status": "blocked_missing_annotations" if annotation_manifest is None else "annotation_manifest_supplied",
                     "recall": None, "precision": None, "face_size_recall": None, "group_photo_recall": None,
                     "annotation_manifest": str(annotation_manifest) if annotation_manifest else None},
        "environment": {"python": platform.python_version(), "platform": platform.platform()},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--model-dir", type=Path, required=True)
    parser.add_argument("--annotations", type=Path)
    parser.add_argument("paths", nargs="+", type=Path)
    args = parser.parse_args()
    report = benchmark(args.paths, args.manifest, args.model_dir, annotation_manifest=args.annotations)
    print(json.dumps(report, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
