"""Local, metadata-only YuNet scale experiment for development diagnostics."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from evaluation.artifacts import load_manifest
from evaluation.face_algorithms import decode_and_preprocess
from evaluation.yunet import DetectionConfig, YuNetAdapter, YuNetError


def run_experiment(paths: list[tuple[str, Path]], manifest: Path, model_dir: Path, strategy="original") -> list[dict]:
    detector = YuNetAdapter(load_manifest(manifest)["yunet"], model_dir)
    results = []
    for label, path in paths:
        try:
            prepared = decode_and_preprocess(path.read_bytes())
            if strategy == "original":
                _, _, diagnostics = detector.detect_faces_with_diagnostics(prepared)
            else:
                _, diagnostics = detector.detect_multi_scale(prepared, DetectionConfig(strategy=strategy))
            results.append({"label": label, **diagnostics})
        except (OSError, ValueError, YuNetError) as error:
            results.append({"label": label, "error_type": type(error).__name__})
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--model-dir", type=Path, required=True)
    parser.add_argument("--strategy", choices=("original", "pyramid", "tiled", "combined"), default="original")
    parser.add_argument("paths", nargs="+", type=Path)
    args = parser.parse_args()
    paths = [(path.stem, path) for path in args.paths]
    print(json.dumps(run_experiment(paths, args.manifest, args.model_dir, args.strategy), separators=(",", ":")))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
