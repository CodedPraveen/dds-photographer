# Phase 3 gallery-wide search progress

Prepared 2026-12-08. **Evaluation Only: isolated synthetic prototype implemented.**
Production gallery search remains Not Implemented. Phase 1 authorized-data
evaluation and approval are still blocked. The Phase 2 draft and all other
pre-existing working-tree changes were preserved.

## Architecture and files

| File | Purpose |
| --- | --- |
| `phase3_search.py` | Query selection, quality checks, exact gallery-scoped PostgreSQL retrieval, photograph ranking and pagination |
| `phase3_search_cli.py` | Private synthetic-input command; no public endpoint |
| `phase3_metrics.py` | Synthetic-only retrieval accounting with explicit query denominators |
| `tests/test_phase3_search.py` | Query validation, ambiguity, quality, configuration and scope cases |
| `tests/test_phase3_search_postgres.py` | PostgreSQL grouping, eligibility, pagination, lifecycle, isolation and pinned-engine search |
| `tests/test_phase3_metrics.py` | Genuine, no-match, failure and invalid-cohort accounting |
| This document | Usage, evidence and limits |

No new migration was required. Search joins the Phase 2 media registry, desired
job, existing face records and face-detail table in `ai_private`. It uses the
guarded disposable PostgreSQL connection. The pre-existing HNSW index remains
available for other research, but this query scores every eligible face in the
selected gallery exactly. Approximate HNSW with post-filtering can underfill a
gallery result; the exact path preserves threshold and pagination semantics.
The gallery predicate is inside a materialized eligible relation before score
calculation. No other gallery's face record enters the scoring relation.

## Query and ranking contract

`Phase3GallerySearch.search` requires a synthetic gallery ID, an explicitly
authorized `EvaluationImage` containing bytes, and a `SearchConfig`. The
existing engine performs strict PNG validation, YuNet detection and SFace
embedding generation. A query with multiple faces requires an explicit
zero-based `face_index`; the service never chooses one implicitly. No face,
invalid image, failed detection, failed embedding, out-of-range selection and
face boxes below the configured minimum edge produce explicit errors. The
only supported similarity metric is cosine, matching the existing SFace and
pgvector evaluation path. Model ID and version must match the engine and the
completed desired indexing job. Search config requires an explicit threshold,
plus bounded page limit (1–100), offset (0–10,000), and minimum face edge
(1–4,096 pixels). These are evaluation settings, not approved recognition or
production quality thresholds.

Per-face score is cosine similarity. A face matches when `score >= threshold`.
Each photograph appears once. Its ranking score is the **best matching face
score**; `matching_face_count` counts faces above threshold, and `faces` lists
their indices, synthetic face IDs, bounding boxes and individual scores. Media
rank by descending best score and then bytewise media ID for stable ties.
Scores are not probabilities of identity. Page count and rows use one
repeatable-read snapshot. Output includes model/version, selected face,
threshold, query checksum, page details and client-observed processing/search
latency. Neither embeddings nor image bytes are returned. Keep the output and
checksum private; the checksum can identify a reused input.

The query excludes inactive galleries, media that are not ready or authorized,
deleted images, superseded or unfinished desired jobs, failed face records,
and mismatched models. A newly queued re-index hides the prior completed face
record until the new desired job succeeds; a failed re-index remains hidden.
Database failures return a generic `database_unavailable` service error without
connection details.
Phase 2 preserves old records for recovery, but the Phase 3 search does not
expose them while the latest desired job is incomplete. Media replacement and
deletion remove indexed faces in the same Phase 2 transaction. No production
photo worker, BullMQ, gallery/visitor APIs, Prisma model or flag was changed.

## Private CLI usage

Run only in the documented isolated evaluator with a read-only synthetic dataset
mount and disposable `ai_private` database, after Phase 2 registration/enqueue/
worker completion. Example placeholder IDs and path:

```sh
python -m evaluation.phase3_search_cli synthetic-gallery-a /evaluation/dataset \
  synthetic-query.png --synthetic --authorized --threshold 0.363 \
  --face-index 0 --limit 20 --offset 0 --min-face-edge 1
```

`0.363` is the existing OpenCV evaluation reference, **not** a calibrated or
approved operating threshold. The command checks the isolated environment and
safe relative path before reading the private query. No HTTP route or public
service was added. The `--synthetic` assertion is an operator declaration, not
proof of provenance or authorization; this prototype only accepts trusted
synthetic fixtures.

## Evaluation methodology and limits

`summarize_synthetic_queries` accepts reviewed synthetic truth sets and ranked
responses (or failure reasons). Its unit is a query. Recall@K counts the share
of successfully processed genuine queries with at least one relevant media in
the first K. Precision@K counts relevant results among the first K, divided by
K, averaged over all successfully processed queries, including no-match cases.
It reports total, processed, failed, genuine and impostor/no-match denominators.
Any failed query makes cohort metrics undefined rather than silently excluding
it. Empty or unsupported cohorts also yield undefined metrics. The helper
rejects non-synthetic cohorts and does not select thresholds. This is smoke
accounting only, not a substitute for the existing strict readiness,
annotation, statistical or approved-freeze workflow. Held-out evaluation must
continue through `staged_evaluation.py`; no held-out dataset was loaded here.

The tests include deterministic synthetic vectors and the repository's bundled
synthetic portrait fixture. They demonstrate behavior, not real-world
recognition quality. No accuracy, FAR, latency SLA, capacity or calibrated
threshold claim is made. A small local database test measures only test-suite
execution time; no representative search benchmark was performed. Query
latency is reported per call for later controlled benchmarking.

## Verification

- Final host full evaluation suite: 310 passed, 49 skipped
  (Docker/Linux/disposable PostgreSQL prerequisites), zero failed; one
  existing Starlette HTTPX deprecation warning.
- Focused host Phase 3 search and metric tests before the final database-error
  regression addition: 9 passed.
- Rebuilt isolated Docker image and ran the packaged full evaluation suite
  against a disposable loopback-only PostgreSQL/pgvector instance: 359 passed,
  zero failed, zero skipped; one existing Starlette HTTPX deprecation warning.
- Python compilation, indentation and `git diff --check` passed. The
  disposable database was stopped and removed after verification.

## Production gates and Phase 4 dependency

Phase 4 can use the internal result structure, explicit face-selection rule,
gallery-scoped ranking and failure codes as design evidence. It cannot connect
visitor selfies to this evaluator. Before any production use, the owner must
approve and verify Phase 1 authorized cohorts/statistics/threshold, face-search
consent and provenance, visitor/gallery access contracts, indexed-media
eligibility, deletion and withdrawal, retention, service identity and replay
protection, model licensing, capacity and latency targets, secure private
delivery, and production worker/storage/database design. `FACE_SEARCH_ENABLED`
remains false.
