"""Private synthetic indexing commands for the isolated evaluation container."""

import argparse
import json
from pathlib import Path

from .artifacts import load_manifest
from .dataset import DatasetError, _dataset_file
from .engine import EvaluationImage, FaceProcessingEngine
from .images import MAX_IMAGE_BYTES
from .indexing import IndexingStore, IndexingWorker
from .isolation import check_environment


ROOT = Path(__file__).parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("register-gallery", "delete-gallery", "report"):
        command = commands.add_parser(name)
        command.add_argument("gallery")
    for name in ("register-media", "enqueue", "delete-media", "status"):
        command = commands.add_parser(name)
        command.add_argument("gallery")
        command.add_argument("media")
        if name == "register-media":
            command.add_argument("root", type=Path)
            command.add_argument("relative_path", type=Path)
            command.add_argument("--synthetic", action="store_true", required=True)
            command.add_argument("--authorized", action="store_true", required=True)
            command.add_argument("--incomplete", action="store_true")
        if name == "enqueue":
            command.add_argument("--request-key", default="initial")
            command.add_argument("--max-attempts", type=int, default=3)
    work = commands.add_parser("work")
    work.add_argument("--once", action="store_true")
    work.add_argument("--lease-seconds", type=int, default=60)
    work.add_argument("--retry-seconds", type=int, default=1)
    args = parser.parse_args()
    check_environment()
    store = IndexingStore()
    result = None
    if args.command == "register-gallery":
        store.register_gallery(args.gallery)
    elif args.command == "register-media":
        check_environment(dataset_root=args.root)
        if args.relative_path.anchor or ".." in args.relative_path.parts:
            raise DatasetError("a safe relative synthetic input path is required")
        path = _dataset_file(args.root.resolve(), args.relative_path, "index-input", MAX_IMAGE_BYTES)
        store.register_media(args.gallery, args.media, EvaluationImage(path.read_bytes(), args.authorized),
                             synthetic=args.synthetic, ready=not args.incomplete)
    elif args.command == "enqueue":
        model = load_manifest(ROOT / "models.json")["sface"]
        result = {"job_id": str(store.enqueue(args.gallery, args.media, (model.id, model.version),
                                             request_key=args.request_key, max_attempts=args.max_attempts))}
    elif args.command == "delete-media":
        store.delete_media(args.gallery, args.media)
    elif args.command == "delete-gallery":
        store.delete_gallery(args.gallery)
    elif args.command == "status":
        result = store.media_status(args.gallery, args.media)
    elif args.command == "report":
        result = store.report(args.gallery)
    else:
        engine = FaceProcessingEngine(ROOT / "models.json", ROOT / "models")
        worker = IndexingWorker(engine, store, lease_seconds=args.lease_seconds, retry_seconds=args.retry_seconds)
        if args.once:
            result = {"claimed": worker.run_once()}
        else:
            worker.start()
            try:
                while not worker.stop_event.wait(.5):
                    pass
            except KeyboardInterrupt:
                pass
            finally:
                stopped = worker.stop()
            result = {"stopped": stopped, "failure": worker.failure}
    print(json.dumps(result, allow_nan=False))
    return 1 if args.command == "work" and not args.once and (not stopped or worker.failure) else 0


if __name__ == "__main__":
    raise SystemExit(main())
