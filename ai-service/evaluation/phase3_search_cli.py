"""Private gallery search CLI for disposable synthetic evaluation inputs."""

import argparse
import json
from pathlib import Path

from .dataset import _dataset_file
from .engine import EvaluationImage, FaceProcessingEngine
from .images import MAX_IMAGE_BYTES
from .isolation import check_environment
from .phase3_search import Phase3GallerySearch, SearchConfig


ROOT = Path(__file__).parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gallery")
    parser.add_argument("dataset_root", type=Path)
    parser.add_argument("relative_path", type=Path)
    parser.add_argument("--synthetic", action="store_true", required=True)
    parser.add_argument("--authorized", action="store_true", required=True)
    parser.add_argument("--face-index", type=int)
    parser.add_argument("--threshold", type=float, required=True)
    parser.add_argument("--metric", choices=("cosine",), default="cosine")
    parser.add_argument("--model-version")
    parser.add_argument("--limit", type=int, default=20)
    parser.add_argument("--offset", type=int, default=0)
    parser.add_argument("--min-face-edge", type=float, default=1)
    args = parser.parse_args()
    if not args.synthetic or not args.authorized:
        parser.error("explicit synthetic evaluation authorization is required")
    if args.relative_path.anchor or ".." in args.relative_path.parts:
        parser.error("safe relative query path required")
    check_environment(dataset_root=args.dataset_root)
    path = _dataset_file(args.dataset_root.resolve(), args.relative_path, "query", MAX_IMAGE_BYTES)
    engine = FaceProcessingEngine(ROOT / "models.json", ROOT / "models")
    model = (engine.recognition_model[0], args.model_version or engine.recognition_model[1])
    config = SearchConfig(model, args.threshold, args.limit, args.offset, args.min_face_edge, args.metric)
    result = Phase3GallerySearch(engine).search(args.gallery, EvaluationImage(path.read_bytes(), True),
                                                  config, face_index=args.face_index)
    print(json.dumps(result, allow_nan=False))


if __name__ == "__main__":
    main()
