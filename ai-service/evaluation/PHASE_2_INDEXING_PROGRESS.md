# Phase 2 background indexing progress

Prepared 2026-12-08. **Status — Implemented evaluation-only prototype. Production
indexing remains Not Implemented and disabled.** This work follows the owner's
explicit scope clarification to use the isolated synthetic evaluation environment.
Phase 1 real-data, statistical and approval gates remain open.

## Scope and files

The existing working-tree draft was inspected and continued. No repository was
cloned, reset or cleaned. All implementation changes stay under
`ai-service/evaluation/`.

| File | Change |
| --- | --- |
| `indexing.py` | Durable synthetic media/job repository, lifecycle guards, heartbeat worker, statuses and operational reports |
| `indexing_cli.py` | Private registration, enqueue, foreground/one-shot worker, status, report and deletion commands |
| `migrations/003_background_indexing.sql` | Disposable ai_private registry, jobs, face metadata, events and constraints |
| `gallery_postgres.py` | Existing atomic scan replacement can participate in the caller's transaction; original independent callers retain their behavior |
| `tests/test_indexing.py` | 13 host-capable authorization, scope, worker, heartbeat and recovery tests |
| `tests/test_indexing_postgres.py` | 21 database, lifecycle, concurrency, CLI and real-model synthetic tests |
| `tests/test_postgres_persistence.py` | Expect migration 003 and isolate the legacy migration test's face-details dependency inside its rollback transaction |
| `PHASE_2_INDEXING_PROGRESS.md` | Architecture, verification, usage and remaining gates |

No production worker, BullMQ integration, media upload, gallery, visitor, admin,
Prisma, API, feature flag or deployment configuration changed. No dependency was
added. `docs/product/MEDIA_PIPELINE.md` remains intact.

## Implemented processing flow

```mermaid
flowchart TD
    G[Register synthetic gallery] --> M[Register bounded authorized synthetic bytes]
    M --> R{Media ready?}
    R -->|No| Hold[Hold outside indexing queue]
    R -->|Yes| Q[Enqueue gallery/media/revision/model/request key]
    Q --> C[Claim durable job and lease token]
    C --> E[Existing FaceProcessingEngine.scan with heartbeat]
    E --> F[Recheck lease, desired job, revision and gallery eligibility]
    F --> T[Atomic existing embedding replacement plus boxes, job and audit event]
    E --> Retry[Detection failure retry or terminal status]
    D[Replace or delete media/gallery] --> I[Invalidate faces, cancel jobs and clear bytes on deletion]
    I --> F
```

Registration and enqueue perform database work only. Recognition executes in a
separate worker thread or process invocation. There is no production upload hook.
The queue is PostgreSQL-backed inside the existing disposable evaluation database.
No Redis service or production queue is required for this prototype.

The worker reuses YuNet detection/geometry validation and SFace alignment and
128-dimensional embedding generation through `FaceProcessingEngine.scan`.
It processes every detected face, including records whose embedding failed.
Existing detector confidence and image/embedding validation remain unchanged.
No new biometric quality threshold, age inference or identity classifier was
introduced. Real-model tests cover synthetic zero-, one- and two-face images.

## Storage and authorization boundary

All new tables are in the guarded disposable `ai_private` environment.

- `evaluation_index_galleries` records synthetic gallery membership and active
  state. Deleted galleries remain inactive tombstones and cannot be revived by
  repeating registration.
- `evaluation_index_media` associates a synthetic media ID with its registered
  gallery, revision, readiness, explicit evaluation authorization, original
  checksum, private BYTEA source and latest desired job.
- `evaluation_index_jobs` records model/version, source revision, request key,
  state, attempts/budget, lease token/deadline, availability, result code,
  accumulated recorded processing duration and timestamps.
- The existing `evaluation_face_records` continues owning embeddings, per-face
  status, model/version, gallery/media IDs and timestamps. Embedding writes use
  the existing repository logic without a second implementation.
- `evaluation_index_face_details` records a deterministic per-job face UUID and
  pixel box for each face position. Its composite foreign key and cascading
  deletion bind metadata to existing face rows; job identity retains revision
  and model provenance. Re-indexing produces new face UUIDs.
- `evaluation_index_events` records fixed action codes, gallery/job references
  and timestamps. Images, embeddings, contact data and exception strings are
  absent from events and operational output.

Migration 003 adds foreign keys, scoped uniqueness, retry/status/size/box checks
and a due-job index. A composite desired-job foreign key prevents selecting a
job belonging to a different media/gallery. PUBLIC privileges are revoked on
new tables and the audit sequence. The migration uses the existing checked,
checksum-tracked migrator and was applied only to our disposable test database.
No production schema or migration was created or applied.

The connection guard still requires the dedicated database name/login and
marker, loopback connection, nonprivileged evaluation identity, and absence of
production credential variables. Every store transaction also checks the existing
container isolation rules. The CLI exposes no HTTP route.

This prototype accepts explicit `synthetic=True` and
`EvaluationImage(..., authorized_non_production=True)` assertions only, with
`synthetic-` gallery/media namespaces. Real authorized photographs remain outside
this implementation's intake contract. Those flags do not prove an image is
synthetic; a trusted operator must supply only synthetic fixtures. The prototype
neither manufactures consent evidence nor reuses `GalleryVisitor.consent`.

## Job lifecycle, retries and idempotency

Jobs move from `pending` to `running`, then `succeeded`, `partial`, `retry` or
`failed`. Source lifecycle changes can move queued/running jobs to `cancelled`.

- Enqueue requires registered, active, ready, authorized media with available
  bytes. Missing galleries/media and incomplete sources fail explicitly.
- The unique key is gallery, media, revision, model ID/version and request key.
  Repeating the same request returns its original job without resetting attempts
  or resurrecting a cancelled/superseded request.
- A new request key explicitly requests another same-source/same-model scan.
  A new model/version also gets a distinct job. The newly desired job cancels
  older queued/running work for that media. Workers claim only their engine's
  exact model/version.
- Claiming increments attempts and assigns a UUID lease token. All state changes
  take the same gallery advisory lock as the face repository, followed by any
  job row lock. Concurrent duplicate claims are rechecked after acquiring locks.
- Heartbeats renew valid leases while inference is running. Expired leases
  cannot be renewed. Crashed work can be reclaimed with a new token within its
  attempt budget; exhaustion becomes `failed` with `lease_exhausted`.
- Completion requires the same live token, unexpired lease, desired job, source
  revision, model, active gallery and eligible media. Late workers cannot commit
  after replacement, deletion or a newer job. Lease comparisons use database
  `clock_timestamp()` so lock waits do not preserve stale transaction-start time.
- Transient `detection_failed` outcomes retry until their fixed job budget is
  exhausted. Invalid images and unauthorized outcomes fail terminally. Embedding
  failures are persisted per face and yield `partial`, including an all-embedding-
  failure scan. `no_face` completes successfully with an empty face index.
- Retries use a configurable delay. Defaults are three attempts, a one-second
  delay and a 60-second renewable lease. These are evaluation tuning values,
  without production retry/SLA approval. No exponential-backoff claim is made.
- Worker connection failures expose the generic `database_unavailable` state
  and retry polling. Other recognized runtime/validation/database errors stop
  with `worker_stopped`, without exposing exception details. A failed commit
  leaves a recoverable lease and cannot silently commit half an index.

The background worker supports cooperative start/stop and one-shot execution.
It cannot interrupt native model inference. Stop reports whether the thread
actually exited; it stops renewing once cancellation is requested. Expired tokens
still fence any eventual late completion. A foreground worker reports a nonzero
exit on stopped-error or incomplete shutdown.

## Replacement, deletion and failure consistency

Re-registering identical bytes and eligibility is idempotent. A changed source
or readiness state advances the media revision, cancels old work and immediately
removes prior face rows and their box metadata. Only newly eligible, explicitly
registered bytes can be enqueued. Replacement failures cannot leave the old
source's embeddings presented as the new source.

A failed detection during a same-source rescan preserves the last committed
index, while the desired job exposes the failure. A successful scan atomically
replaces face rows, face details, job state and audit event. Failed constraints
roll that entire completion back, preserving the previous valid rows.

Media deletion clears stored image bytes, eligibility and desired job, advances
revision, cancels work and deletes face/box data. Gallery deletion applies that
behavior to every registered media item and leaves the gallery inactive. Other
galleries remain unaffected. Jobs and events retain operational history until
the disposable environment is destroyed. Re-registering a deleted media item
requires an explicit new authorized synthetic registration and a new revision.

These lifecycle guarantees apply to this indexing store and worker. Older
standalone evaluation helpers remain internal trusted fixture interfaces. Future
Phase 3 integration must use the controlled catalog/lifecycle entry points.

## Operational visibility

`media_status` returns readiness, current revision, requested model, desired job
status/result/attempts and per-face UUID, status, box and producing model. It
returns no source bytes or embeddings. Pending re-indexing can still show the
previous producing model in the face metadata.

`report` returns counts for all job states, attempts, retries, cumulative recorded
processing duration, model/version face distribution, historically indexed media
and currently completed eligible media. A zero-face completed image counts as
indexed media. Durations exclude attempts that crash before recording completion.
A historical success remains historical after deletion; current counts drop.

## Reproduction and private CLI

Build with the current evaluation Dockerfile and provision the disposable marked
PostgreSQL/pgvector environment from [PGVECTOR_EVALUATION.md](PGVECTOR_EVALUATION.md).
Keep network, capability, non-root, read-only and credential isolation settings.
The existing Dockerfile packages all evaluation Python files, tests and SQL
migrations, including 003. Do not connect these commands to application data.

Using the documented isolated `run_eval` wrapper with a read-only synthetic
fixture root mounted at `/fixtures`, a workflow is

```sh
run_eval python -m evaluation.migrate_postgres
run_eval python -m evaluation.indexing_cli register-gallery synthetic-demo
run_eval python -m evaluation.indexing_cli register-media synthetic-demo synthetic-photo /fixtures input.png --synthetic --authorized
run_eval python -m evaluation.indexing_cli enqueue synthetic-demo synthetic-photo
run_eval python -m evaluation.indexing_cli work --once
run_eval python -m evaluation.indexing_cli status synthetic-demo synthetic-photo
run_eval python -m evaluation.indexing_cli report synthetic-demo
run_eval python -m evaluation.indexing_cli delete-media synthetic-demo synthetic-photo
run_eval python -m evaluation.indexing_cli delete-gallery synthetic-demo
```

Prepare a supported synthetic PNG using the established test-fixture preparation
procedure. The original generated portrait contains metadata and is correctly
rejected by the strict image parser if supplied unchanged. No production image
conversion or upload workflow is added. `--incomplete` registers an unavailable
source without enqueueing it. `--request-key` makes explicit re-index requests
idempotent. `work` without `--once` runs until interrupted or stopped by a fatal
worker error. Use the model's actual pinned evaluation version; the CLI enqueues
that version automatically. No private media or embeddings are printed.

## Verification and corrections

Final checks on 2026-12-08

| Check | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Full host evaluation suite | 300 | 0 | 46 |
| Full packaged Docker suite | 346 | 0 | 0 |
| Focused indexing/persistence/gallery-search PostgreSQL modules | 46 | 0 | 0 |

Host skips require disposable PostgreSQL, isolated Docker or Linux symlink
semantics. Both full suites emit the existing Starlette HTTPX TestClient
deprecation warning. Host and container Python compilation passed. `tabnanny`
indentation checks and `git diff --check` passed. No Python linter configuration
was found in the repository; no additional lint dependency was installed.
Node lint/build were inapplicable because application files were untouched.

Commands from the repository root

```sh
python -m pytest -q -rs -p no:cacheprovider ai-service/evaluation/tests
python -m compileall -q ai-service/evaluation
python -m tabnanny ai-service/evaluation
git diff --check
```

Docker used the rebuilt `dds-face-eval:indexing` image and the documented pinned
pgvector image in a no-external-network shared loopback namespace. It had no
published ports. The evaluator ran non-root with read-only root, all capabilities
dropped, no-new-privileges, bounded tmpfs, two CPUs and 2 GiB RAM. Migrations
001–003 and their checksum/idempotency behavior executed in the disposable
marked database. The final tests ran packaged files without a source mount.
The disposable database was removed after verification.

Coverage includes unauthorized/production scope rejection, missing/incomplete
media, simultaneous enqueue/claims, idempotent finish, delayed and exhausted
retries, renewal/reclaim, stale completion rejection, per-face partial failures,
empty/corrupt inputs, replacement/deletion while a job is leased, gallery isolation,
model upgrades, manual re-index keys, rollback after a box constraint failure,
transient connection failure polling, cooperative shutdown, operational privacy,
CLI lifecycle and real pinned-model inference on synthetic single/multi-face PNGs.

Early runs caught test-input issues: direct use of the metadata-bearing generated
original and a tiny 8-by-8 blank that did not reliably exercise YuNet's no-face
path. Tests now use the existing trusted synthetic re-encoding procedure and a
320-by-320 blank. Detection-error tests continue to assert failure and retry
behavior. Validation rules and recognition algorithms were not changed.

## Remaining gates and Phase 3 readiness

The prototype supplies durable synthetic jobs, lifecycle-fenced multi-face records
and private observability for future isolated gallery-search experiments. It
establishes no production service, throughput SLA or real recognition-quality claim.
Phase 3 application integration remains gated.

Before production work, obtain the approvals in the official roadmap for subject
association and authorization, adult/minor handling, optional face-search consent,
retention/withdrawal and deletion including backups, model licensing and Phase 1
accuracy/calibration evidence. Existing gallery-entry consent grants none of those
permissions. Real-photo intake, calibration and held-out requirements remain intact.

Further production requirements include authenticated service contracts, approved
least-privilege runtime/migrator roles, private infrastructure, secrets/TLS,
operational metrics/alerts, capacity/failure tests and a reviewed production job
architecture. This PostgreSQL queue does not replace the selected production
Redis/BullMQ direction. Production schemas, uploads, admin UI, photo workers and
BullMQ were untouched. No production biometric processing was enabled.

The new tables deliberately store sensitive evaluation image bytes/embeddings;
PUBLIC revocation is not encryption or a complete retention policy. No real data
should enter this synthetic prototype. Disposable database destruction handles
this test environment's lifetime. Backup erasure, durable multi-store deletion,
human authorization verification and deployment operations remain unimplemented.
No load benchmark, adversarial process sandbox or real server outage/restore
exercise is claimed. Transient connection behavior has controlled failure tests.

`FACE_SEARCH_ENABLED=false` remains mandatory. No commit, push, merge or
deployment occurred.
