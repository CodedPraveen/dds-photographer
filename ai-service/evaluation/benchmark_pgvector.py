"""Compare scoped cosine top-k searches over deterministic synthetic vectors."""

import argparse
import json
from statistics import median
from time import perf_counter

import numpy as np

from .isolation import check_environment
from .postgres import connect
from .sface import EMBEDDING_DIMENSION, SFaceAdapter


SCOPE = "gallery_id = %s AND model_id = 'sface' AND model_version = '2021dec'"
ARRAY_QUERY = f"SELECT media_id, embedding FROM bench_arrays WHERE {SCOPE}"
DISTANCE = "embedding OPERATOR(ai_private.<=>) %s::real[]::ai_private.vector(128)"
VECTOR_QUERY = f"""
    SELECT media_id
    FROM bench_vectors WHERE {SCOPE}
    ORDER BY {DISTANCE}
    LIMIT %s
"""


def prepare(connection, size, rng):
    connection.execute("""
        CREATE TEMP TABLE bench_arrays (
            media_id integer, gallery_id integer, model_id text, model_version text, embedding real[]
        ) ON COMMIT DROP
    """)
    with connection.cursor().copy("COPY bench_arrays FROM STDIN") as copy:
        for start in range(0, size, 1024):
            vectors = rng.standard_normal((min(1024, size - start), EMBEDDING_DIMENSION), dtype=np.float32)
            for media, vector in enumerate(vectors, start):
                gallery = 4 if media % 100 == 0 else media % 4
                version = "older" if media % 11 == 0 else "2021dec"
                copy.write_row((media, gallery, "sface", version, vector.tolist()))
    connection.execute("""
        CREATE TEMP TABLE bench_vectors ON COMMIT DROP AS
        SELECT media_id, gallery_id, model_id, model_version, embedding::ai_private.vector(128) AS embedding
        FROM bench_arrays
    """)
    connection.execute("CREATE INDEX bench_arrays_scope ON bench_arrays (gallery_id, model_id, model_version)")
    connection.execute("CREATE INDEX bench_vectors_scope ON bench_vectors (gallery_id, model_id, model_version)")
    started = perf_counter()
    connection.execute("""
        CREATE INDEX bench_vectors_hnsw ON bench_vectors USING hnsw (embedding ai_private.vector_cosine_ops)
    """)
    build_seconds = perf_counter() - started
    connection.execute("ANALYZE bench_arrays")
    connection.execute("ANALYZE bench_vectors")
    sizes = connection.execute("""
        SELECT pg_relation_size('pg_temp.bench_arrays_scope'),
               pg_relation_size('pg_temp.bench_vectors_scope'),
               pg_relation_size('pg_temp.bench_vectors_hnsw')
    """).fetchone()
    return dict(zip(("array_scope", "vector_scope", "hnsw"), sizes, strict=True)), build_seconds


def plan_nodes(node):
    yield node.get("Index Name", node["Node Type"])
    for child in node.get("Plans", ()):
        yield from plan_nodes(child)


def timed_queries(queries, search):
    search(queries[0])  # Warm up each method before recording round-trip time.
    timings = []
    results = []
    for query in queries:
        started = perf_counter()
        results.append(search(query))
        timings.append((perf_counter() - started) * 1000)
    return results, median(timings)


def measure(connection, gallery, queries, limit, ef_search):
    def array_search(query):
        scores = [
            (SFaceAdapter.cosine_similarity(query, embedding), media_id)
            for media_id, embedding in connection.execute(ARRAY_QUERY, (gallery,))
        ]
        return [media_id for _, media_id in sorted(scores, key=lambda row: (-row[0], row[1]))[:limit]]

    def vector_search(query):
        return [row[0] for row in connection.execute(VECTOR_QUERY, (gallery, query.tolist(), limit))]

    def vector_plan(sql):
        plan = connection.execute(
            "EXPLAIN (FORMAT JSON) " + sql, (gallery, queries[0].tolist(), limit),
        ).fetchone()[0]
        return list(plan_nodes(plan[0]["Plan"]))

    def recall(results, exact):
        return sum(len(set(found) & set(expected)) / len(expected) for found, expected in zip(
            results, exact, strict=True,
        )) / len(exact)

    candidates = connection.execute(f"SELECT count(*) FROM bench_arrays WHERE {SCOPE}", (gallery,)).fetchone()[0]
    connection.execute("SELECT set_config('hnsw.ef_search', %s, true)", (str(ef_search),))
    natural_plan = vector_plan(VECTOR_QUERY)
    baseline, baseline_ms = timed_queries(queries, array_search)
    # Adding zero keeps the exact distance order while preventing ANN index ordering.
    exact_sql = VECTOR_QUERY.replace(DISTANCE, f"({DISTANCE}) + 0")
    exact_plan = vector_plan(exact_sql)
    exact, exact_ms = timed_queries(
        queries, lambda query: [
            row[0] for row in connection.execute(exact_sql, (gallery, query.tolist(), limit))
        ],
    )
    connection.execute("SET LOCAL enable_seqscan = off")
    connection.execute("SET LOCAL enable_sort = off")
    hnsw_plan = vector_plan(VECTOR_QUERY)
    if "bench_vectors_hnsw" not in hnsw_plan:
        raise RuntimeError(f"Planner did not select HNSW: {hnsw_plan}")
    approximate, approximate_ms = timed_queries(queries, vector_search)
    connection.execute("SET LOCAL enable_seqscan = on")
    connection.execute("SET LOCAL enable_sort = on")
    return {
        "gallery": gallery,
        "eligible_faces": candidates,
        "median_ms": {"array_python": baseline_ms, "vector_exact": exact_ms, "vector_hnsw": approximate_ms},
        "recall": {"array_python": recall(baseline, exact), "vector_exact": 1.0, "vector_hnsw": recall(approximate, exact)},
        "natural_top_k_plan": natural_plan,
        "exact_plan": exact_plan,
        "forced_hnsw_plan": hnsw_plan,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sizes", type=int, nargs="+", default=[1000, 10000, 100000])
    parser.add_argument("--queries", type=int, default=5)
    parser.add_argument("--limit", type=int, default=10)
    parser.add_argument("--ef-search", type=int, default=100)
    parser.add_argument("--seed", type=int, default=417)
    args = parser.parse_args()
    if min(args.sizes) < 1000 or args.queries < 1 or args.limit < 1 or not 1 <= args.ef_search <= 1000:
        parser.error("require sizes >= 1000, positive query count and limit, and ef-search from 1 to 1000")
    check_environment()
    for size in args.sizes:
        rng = np.random.default_rng(args.seed)
        queries = rng.standard_normal((args.queries, EMBEDDING_DIMENSION), dtype=np.float32)
        with connect() as connection:
            server, extension = connection.execute("""
                SELECT current_setting('server_version'), extversion FROM pg_extension WHERE extname = 'vector'
            """).fetchone()
            connection.execute("SET LOCAL maintenance_work_mem = '128MB'")
            sizes, build_seconds = prepare(connection, size, rng)
            results = [measure(connection, gallery, queries, args.limit, args.ef_search) for gallery in (0, 4)]
        print(json.dumps({
            "postgres": server, "pgvector": extension, "size": size, "seed": args.seed,
            "queries": args.queries, "limit": args.limit, "ef_search": args.ef_search,
            "index_bytes": sizes, "hnsw_build_seconds": build_seconds, "scopes": results,
        }), flush=True)


if __name__ == "__main__":
    main()
