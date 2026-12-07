"""Benchmark gallery-scoped, best-face-per-media retrieval on synthetic data."""

import argparse
import json
import math
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from statistics import median
from time import perf_counter
from uuid import uuid4

import numpy as np

from .isolation import check_environment
from .postgres import connect
from .sface import EMBEDDING_DIMENSION, SFaceAdapter


SCOPE = "gallery = %s AND model = 'sface' AND version = 'current' AND status = 'ok' AND embedding IS NOT NULL"
DISTANCE = "embedding OPERATOR(ai_private.<=>) %s::real[]::ai_private.vector(128)"


def gallery_for(media):
    slot = media % 100
    if slot < 45:
        return media % 2
    if slot < 75:
        return 2 + media // 100 % 10
    return 12 + media // 100 % 75


def dataset(size, rng):
    for media in range((size + 2) // 3):
        center = rng.standard_normal(EMBEDDING_DIMENSION, dtype=np.float32)
        model = "other" if media % 13 == 0 else "sface"
        version = "older" if media % 7 == 0 else "current"
        for face in range(min(3, size - media * 3)):
            failed = (media * 3 + face) % 41 == 0
            vector = None if failed else (center + .3 * rng.standard_normal(
                EMBEDDING_DIMENSION, dtype=np.float32,
            )).tolist()
            yield (gallery_for(media), media, face, model, version, "failed" if failed else "ok", vector)


def build(connection, schema, size, rng, global_only):
    connection.execute("SET LOCAL maintenance_work_mem = '128MB'")
    connection.execute(f"""
        CREATE SCHEMA {schema};
        CREATE TABLE {schema}.arrays
            (gallery integer, media integer, face integer, model text, version text, status text, embedding real[]);
        CREATE TABLE {schema}.vectors (LIKE {schema}.arrays);
        ALTER TABLE {schema}.vectors ALTER COLUMN embedding TYPE ai_private.vector(128)
            USING embedding::ai_private.vector(128)
    """)
    start = perf_counter()
    with connection.cursor().copy(f"COPY {schema}.arrays FROM STDIN") as copy:
        for row in dataset(size, rng):
            copy.write_row(row)
    array_insert = perf_counter() - start
    start = perf_counter()
    connection.execute(f"INSERT INTO {schema}.vectors SELECT * FROM {schema}.arrays")
    vector_insert = perf_counter() - start
    for table in ("arrays", "vectors"):
        connection.execute(f"CREATE INDEX {table}_scope ON {schema}.{table} (gallery, model, version, media)")
        connection.execute(f"ANALYZE {schema}.{table}")
    builds = {}
    indexes = (
        ("global_hnsw", "status = 'ok' AND embedding IS NOT NULL"),
        ("aligned_hnsw", "gallery = 12 AND model = 'sface' AND version = 'current' "
                         "AND status = 'ok' AND embedding IS NOT NULL"),
    )
    for name, predicate in indexes[:1] if global_only else indexes:
        start = perf_counter()
        connection.execute(f"""
            CREATE INDEX {name} ON {schema}.vectors
            USING hnsw (embedding ai_private.vector_cosine_ops) WHERE {predicate}
        """)
        builds[name] = {"seconds": perf_counter() - start, "bytes": connection.execute(
            "SELECT pg_relation_size(%s::regclass)", (f"{schema}.{name}",),
        ).fetchone()[0]}
    start = perf_counter()
    with connection.transaction(force_rollback=True):
        deleted = connection.execute(f"DELETE FROM {schema}.vectors WHERE gallery = 1 AND media = 1").rowcount
        inserted = connection.execute(f"""
            INSERT INTO {schema}.vectors SELECT * FROM {schema}.arrays WHERE gallery = 1 AND media = 1
        """).rowcount
        if (deleted, inserted) != (3, 3):
            raise RuntimeError("Synthetic rescan must replace exactly three faces")
    return {"array_copy_s": array_insert, "vector_insert_s": vector_insert,
            "three_face_rescan_ms": (perf_counter() - start) * 1000, "indexes": builds}


def native_query(schema, gallery, approximate, workload):
    distance = DISTANCE if approximate else f"({DISTANCE}) + 0"
    scope = SCOPE.replace("gallery = %s", f"gallery = {gallery}")  # Gallery comes from the fixed workload.
    shortlist = "ORDER BY distance LIMIT %s" if approximate else ""
    threshold = "WHERE 1 - distance >= %s" if workload == "threshold" else ""
    limit = "LIMIT %s" if workload == "top_k" else ""
    return f"""
        WITH candidates AS MATERIALIZED (
            SELECT media, {distance} AS distance FROM {schema}.vectors WHERE {scope} {shortlist}
        ), best AS (
            SELECT media, min(distance) AS distance FROM candidates GROUP BY media
        ), ranked AS (
            SELECT media, distance FROM best {threshold} ORDER BY distance, media {limit}
        )
        SELECT (SELECT count(*) FROM candidates),
               coalesce(jsonb_agg(jsonb_build_array(media, 1 - distance) ORDER BY distance, media), '[]')
        FROM ranked
    """


def timing(values):
    ordered = sorted(values)
    return {"p50": median(ordered), "p95": ordered[math.ceil(.95 * len(ordered)) - 1],
            "p99": ordered[math.ceil(.99 * len(ordered)) - 1]}


def overlap(results, truth):
    recalls, counts, underfilled, score_error = [], [], 0, 0.0
    for (candidates, rows), (_, expected) in zip(results, truth, strict=True):
        actual, target = dict(rows), dict(expected)
        common = actual.keys() & target.keys()
        score_error = max(score_error, max((abs(actual[key] - target[key]) for key in common), default=0))
        recalls.append(len(common) / len(target) if target else float(not actual))
        counts.append(candidates)
        underfilled += len(rows) < len(expected)
    return {"recall": sum(recalls) / len(recalls), "candidate_median": median(counts),
            "result_count_median": median([len(rows) for _, rows in results]), "underfilled": underfilled,
            "max_common_score_error": score_error}


def array_results(connection, schema, gallery, probe, workload, k, threshold):
    rows = connection.execute(
        f"SELECT media, embedding FROM {schema}.arrays WHERE {SCOPE}", (gallery,),
    ).fetchall()
    scores = {}
    for media, vector in rows:
        score = SFaceAdapter.cosine_similarity(probe, vector)
        scores[media] = max(score, scores.get(media, -math.inf))
    ranked = sorted(scores.items(), key=lambda row: (-row[1], row[0]))
    selected = ranked[:k] if workload == "top_k" else [row for row in ranked if row[1] >= threshold]
    return len(rows), selected


def configure(connection, mode, ef):
    if mode == "exact":
        return
    connection.execute("SELECT set_config('hnsw.ef_search', %s, true)", (str(ef),))
    connection.execute("SELECT set_config('hnsw.iterative_scan', %s, true)",
                       ("strict_order" if mode == "iterative" else "off",))
    connection.execute("SET LOCAL enable_seqscan = off")
    connection.execute("SET LOCAL enable_sort = off")


def measure(call, probes):
    start = perf_counter()
    call(probes[0])
    first = (perf_counter() - start) * 1000
    results, latencies = [], []
    for probe in probes:
        start = perf_counter()
        results.append(call(probe))
        latencies.append((perf_counter() - start) * 1000)
    return results, {"first_ms": first, "warm_ms": timing(latencies)}


def plan_indexes(node):
    indexes = [node["Index Name"]] if "Index Name" in node else []
    for child in node.get("Plans", []):
        indexes.extend(plan_indexes(child))
    return indexes


def run_scope(schema, gallery, workload, probes, args, modes):
    results = {}
    tail = args.k if workload == "top_k" else args.threshold
    truth = None
    for mode, ef in modes:
        approximate = mode != "exact"
        query = native_query(schema, gallery, approximate, workload)
        def params(probe):
            return (probe, args.candidates, tail) if approximate else (probe, tail)
        with connect() as connection:
            default_plan = connection.execute(
                "EXPLAIN (FORMAT JSON) " + query, params(probes[0]),
            ).fetchone()[0][0]["Plan"]
            configure(connection, mode, ef)
            rows, stats = measure(lambda probe: connection.execute(query, params(probe)).fetchone(), probes)
            plan = connection.execute("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) " + query,
                                      params(probes[0])).fetchone()[0][0]
        if not approximate:
            truth = rows
        results[f"{mode}_{ef}" if approximate else mode] = {
            **stats, **overlap(rows, truth), "default_indexes": plan_indexes(default_plan),
            "measured_indexes": plan_indexes(plan["Plan"]), "explain": plan,
        }

    with connect() as connection:
        rows, stats = measure(lambda probe: array_results(
            connection, schema, gallery, probe, workload, args.k, args.threshold,
        ), probes)
    results["python_array"] = {**stats, **overlap(rows, truth)}

    query = native_query(schema, gallery, False, workload)
    with ExitStack() as stack, ThreadPoolExecutor(max_workers=args.workers) as pool:
        workers = [stack.enter_context(connect()) for _ in range(args.workers)]
        start = perf_counter()
        futures = [
            pool.submit(lambda conn, batch: [conn.execute(query, (probe, tail)).fetchone() for probe in batch],
                        conn, probes[index::args.workers])
            for index, conn in enumerate(workers)
        ]
        for future in futures:
            future.result()
        results["exact"]["concurrent_qps"] = len(probes) / (perf_counter() - start)
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sizes", nargs="+", type=int, default=[1000, 10000, 100000])
    parser.add_argument("--queries", type=int, default=30)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--k", type=int, default=10)
    parser.add_argument("--candidates", type=int, default=60)
    parser.add_argument("--threshold", type=float, default=.363)
    parser.add_argument("--ef", nargs="+", type=int, default=[40, 160])
    parser.add_argument("--seed", type=int, default=417)
    parser.add_argument("--global-only", action="store_true", help="omit the gallery-aligned partial index")
    args = parser.parse_args()
    if min(args.sizes) < 1000 or args.queries < args.workers or min(args.workers, args.k, args.candidates) < 1:
        parser.error("require size >= 1,000 and positive counts with at least one query per worker")
    if not -1 <= args.threshold <= 1 or any(not 1 <= ef <= 1000 for ef in args.ef):
        parser.error("threshold must be within [-1, 1] and ef-search within [1, 1000]")
    check_environment()
    for size in args.sizes:
        schema = "bench_" + uuid4().hex
        rng = np.random.default_rng(args.seed)
        try:
            with connect() as connection:
                server, vector = connection.execute(
                    "SELECT current_setting('server_version'), extversion FROM pg_extension WHERE extname = 'vector'"
                ).fetchone()
                iterative = tuple(map(int, vector.split(".")[:2])) >= (0, 8)
                config = dict(connection.execute("""
                    SELECT name, setting || coalesce(unit, '') FROM pg_settings
                    WHERE name IN ('shared_buffers','work_mem','effective_cache_size','max_parallel_workers')
                """).fetchall())
                storage = build(connection, schema, size, rng, args.global_only)
                shape = connection.execute(f"""
                    SELECT count(DISTINCT gallery), count(DISTINCT media), count(DISTINCT model),
                           count(DISTINCT version), count(*) FILTER (WHERE status = 'failed')
                    FROM {schema}.vectors
                """).fetchone()
            for gallery in (0, 12):
                with connect() as connection:
                    seeds = [row[0] for row in connection.execute(f"""
                        SELECT embedding FROM {schema}.arrays WHERE {SCOPE} ORDER BY media, face LIMIT %s
                    """, (gallery, args.queries))]
                if not seeds:
                    continue
                probes = [(np.asarray(seeds[index % len(seeds)], dtype=np.float32) + .25 * rng.standard_normal(
                    EMBEDDING_DIMENSION, dtype=np.float32,
                )).tolist() for index in range(args.queries)]
                modes = [("exact", 0), *(("hnsw", ef) for ef in args.ef)]
                if iterative:
                    modes.append(("iterative", args.ef[0]))
                for workload in ("top_k", "threshold"):
                    results = run_scope(schema, gallery, workload, probes, args, modes)
                    print(json.dumps({"size": size, "gallery": gallery, "workload": workload,
                                      "postgres": server, "pgvector": vector, "db_config": config,
                                      "settings": vars(args), "storage": storage,
                                      "shape": dict(zip(("galleries", "media", "models", "versions", "failed"), shape, strict=True)),
                                      "results": results}), flush=True)
        finally:
            with connect() as connection:
                connection.execute(f"DROP SCHEMA IF EXISTS {schema} CASCADE")


if __name__ == "__main__":
    main()
