"""Offline, synthetic-only file handoff to the existing evaluation engine."""

import argparse
import hashlib
import json
from pathlib import Path

from .dataset import _dataset_file, validate_image
from .engine import EvaluationImage, FaceProcessingEngine
from .indexing import IndexingStore, IndexingWorker
from .isolation import check_environment
from .phase3_search import Phase3GallerySearch, SearchConfig

ROOT = Path(__file__).parent


def validate_manifest(raw, fixture_root):
    if not isinstance(raw, dict) or raw.get("version") != 1 or raw.get("dataset_type") != "synthetic" or raw.get("authorization") != "authorized":
        raise ValueError("synthetic evaluation authorization required")
    gallery = raw.get("gallery_id")
    if not isinstance(gallery, str) or not gallery.startswith("synthetic-"):
        raise ValueError("synthetic gallery required")
    items = raw.get("fixtures")
    if not isinstance(items, list) or not items:
        raise ValueError("fixtures required")
    seen = set()
    for item in items:
        if not isinstance(item, dict) or item.get("gallery_id") != gallery or item.get("authorization") != "authorized" or item.get("synthetic") is not True:
            raise ValueError("fixture authorization or gallery mismatch")
        media, revision, name, digest = (item.get(key) for key in ("media_id", "revision", "path", "sha256"))
        if not isinstance(media, str) or not media.startswith("synthetic-") or media in seen or type(revision) is not int or revision < 1:
            raise ValueError("invalid media reference")
        if not isinstance(name, str) or not name.endswith(".png") or Path(name).name != name or not isinstance(digest, str) or len(digest) != 64:
            raise ValueError("invalid fixture path or checksum")
        path = _dataset_file(fixture_root.resolve(), Path(name), media, 10 * 1024 * 1024)
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError("fixture checksum mismatch")
        validate_image(path)
        seen.add(media)
    return gallery, items


def run(manifest_path, fixture_root):
    check_environment(dataset_root=fixture_root)
    raw = json.loads(manifest_path.read_text(encoding="utf-8"))
    gallery, items = validate_manifest(raw, fixture_root)
    engine = FaceProcessingEngine(ROOT / "models.json", ROOT / "models")
    store = IndexingStore()
    store.register_gallery(gallery)
    for item in items:
        data = (fixture_root / item["path"]).read_bytes()
        store.register_media(gallery, item["media_id"], EvaluationImage(data, True), synthetic=True)
        store.enqueue(gallery, item["media_id"], engine.recognition_model, request_key=f'revision-{item["revision"]}')
    worker = IndexingWorker(engine, store)
    while worker.run_once():
        pass
    result = {"version": 1, "dataset_type": "synthetic", "gallery_id": gallery,
              "model": {"id": engine.recognition_model[0], "version": engine.recognition_model[1]},
              "media": [{"media_id": item["media_id"], "revision": item["revision"],
                         "status": store.media_status(gallery, item["media_id"])["job_status"]} for item in items]}
    query = raw.get("query")
    if query:
        path = _dataset_file(fixture_root.resolve(), Path(query["path"]), "query", 10 * 1024 * 1024)
        if query.get("authorization") != "authorized" or query.get("synthetic") is not True or hashlib.sha256(path.read_bytes()).hexdigest() != query.get("sha256"):
            raise ValueError("query authorization invalid")
        if type(query.get("threshold")) not in (int, float):
            raise ValueError("evaluation threshold required")
        search = Phase3GallerySearch(engine).search(gallery, EvaluationImage(path.read_bytes(), True), SearchConfig(engine.recognition_model, query["threshold"]))
        result["matches"] = [{"galleryId": gallery, "mediaId": row["media_id"], "score": row["best_score"],
                              "mediaRevision": next(item["revision"] for item in items if item["media_id"] == row["media_id"]),
                              "modelId": result["model"]["id"], "modelVersion": result["model"]["version"]}
                             for row in search["results"]]
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("manifest", type=Path)
    parser.add_argument("fixtures", type=Path)
    parser.add_argument("result", type=Path)
    args = parser.parse_args()
    result = run(args.manifest, args.fixtures)
    args.result.write_text(json.dumps(result, allow_nan=False), encoding="utf-8")


if __name__ == "__main__":
    main()
