# Gallery search performance evaluation

Use the disposable [pgvector setup](PGVECTOR_EVALUATION.md) and run these commands in the isolated evaluator:

```sh
run_eval python -m evaluation.benchmark_gallery_search > gallery_performance_results.jsonl
run_eval python -m evaluation.benchmark_gallery_search --sizes 10000 --global-only > gallery_performance_global_only.jsonl
```

[Full measurements and query plans](gallery_performance_results.jsonl) · [Global-only index control](gallery_performance_global_only.jsonl) · [Interpretation limits](GALLERY_EVALUATION_LIMITATIONS.md)

## Configuration

PostgreSQL 18.7 and pgvector 0.8.7 ran in disposable Docker Desktop 29.6.1 on an AMD Ryzen 5 5500H. The Docker VM reported eight CPUs and 6.70 GiB memory. The evaluator container was limited to two CPUs and 2 GiB. PostgreSQL had no separate CPU or memory cap and used 256 MiB of shared-memory capacity, `shared_buffers=163848kB`, `work_mem=4096kB` and `effective_cache_size=5242888kB`. Index builds requested `maintenance_work_mem=128MB`. An aggregate database sample during the 100,000-face workload showed 30.9% CPU and 289.5 MiB memory.

The seed was 417. Datasets had 1,000, 10,000 and 100,000 synthetic face records across 8, 45 and 87 galleries respectively. Every complete media item had three correlated synthetic faces. Rows spanned two model IDs and two versions and included failed/null faces. Gallery 0 represents the broad scope. Gallery 12 represents the selective scope and gets a partial HNSW index restricted to the evaluated gallery, model and version.

Each method used the same 30 probes per scope and workload. Top-k requested ten media. Threshold search used the experimental 0.363 reference. Approximate methods ranked up to 60 eligible face candidates before grouping by media. The settings were `ef_search=40`, `ef_search=160`, and `ef_search=40` with strict iterative scanning. HNSW measurements used planner settings that favored index ordering. Both the default planner and measured plan are retained in the JSON Lines files. PostgreSQL execution times come from separate `EXPLAIN (ANALYZE, BUFFERS)` samples. Latency percentiles include client round trips. Exact throughput uses four open connections.

## Filter-aligned control

At 10,000 records, the selective gallery's global-only HNSW plan at `ef_search=40` returned a median of three faces before media aggregation. Top-10 recall was 12% and all 30 result lists were underfilled. Increasing `ef_search` to 160 yielded 15% recall. Strict iterative scanning reached 100% recall in this control. With the partial index enabled, the measured approximate plan selected the partial index and recovered the exact top ten in this scope. The default planner still used the scope B-tree and sort in the 10,000-record selective scope.

For the threshold workload the probes were generated near enrolled vectors, and the median exact result was one media item. Recall in this favorable workload does not establish that a bounded HNSW shortlist can return every media item that qualifies at a given threshold.

## Recorded comparison at 100,000 face records

Latencies are milliseconds. HNSW p50 uses `ef_search=40`. Recall columns list `ef_search=40`, `ef_search=160`, and strict iterative scanning at 40, in that order.

| Scope | Workload | Eligible faces | Python p50 | Exact p50 / p95 / p99 | HNSW p50 | HNSW recall | Exact queries/s |
| --- | --- | ---: | ---: | --- | ---: | --- | ---: |
| Broad | Top 10 | 17,778 | 1,312.91 | 16.48 / 17.41 / 17.72 | 2.05 | 50.0% / 80.3% / 76.3% | 178 |
| Broad | Threshold | 17,778 | 1,324.39 | 19.28 / 24.34 / 26.29 | 3.38 | 100% / 100% / 100% | 158 |
| Selective | Top 10 | 285 | 20.92 | 1.16 / 1.41 / 1.57 | 0.75 | 100% / 100% / 100% | 1,658 |
| Selective | Threshold | 285 | 21.45 | 1.19 / 1.45 / 1.47 | 0.73 | 100% / 100% / 100% | 1,591 |

The broad top-10 HNSW workload underfilled 29 of 30 result lists at `ef_search=40`. The measured and default approximate plans selected the global HNSW index for the broad scope and the aligned HNSW index for the selective scope at this size. Python and PostgreSQL exact results matched throughout the recorded run. Score differences come from floating-point arithmetic and are recorded in the JSON Lines files.

| Face records | Array load (s) | Vector insert (s) | Three-face rescan (ms) | Global HNSW size / build | Aligned HNSW size / build |
| ---: | ---: | ---: | ---: | --- | --- |
| 1,000 | 0.197 | 0.003 | 2.42 | 0.79 MiB / 0.130 s | 56 KiB / 0.003 s |
| 10,000 | 2.124 | 0.045 | 4.05 | 7.75 MiB / 2.727 s | 56 KiB / 0.032 s |
| 100,000 | 22.113 | 0.552 | 9.10 | 77.45 MiB / 21.944 s | 240 KiB / 0.087 s |

Load and insert timings precede index creation. Rescan timing includes deleting and reinserting three verified rows with indexes present and rolling back that measurement transaction.
