# Production Face Search Architecture

**Status:** APPROVED TARGET / IMPLEMENTATION NOT STARTED  
**Scope:** Commercial production indexing and gallery-scoped face search for the single-photographer DDS website.  
**Current activation:** `FACE_SEARCH_ENABLED=false`

This document supersedes the earlier “production not authorized” wording as the
target architecture decision for the upcoming implementation. It does not claim
that production face search is already deployed or enabled.

## 1. Boundary and principles

- DDS remains a single-photographer website, not a multi-tenant SaaS product.
- Face search is optional and must never be required for ordinary gallery access.
- Selfie processing requires separate affirmative face-search consent.
- Only explicitly eligible, authorized gallery media may be indexed.
- YuNet, OpenCV alignment, and the pinned SFace 128-dimensional model remain unchanged.
- No raw images, embeddings, secrets, or identity evidence are logged.
- Every record and query is gallery-scoped and model-version-scoped.
- Production activation follows staging verification and a recorded launch decision.

## 2. Target production topology — APPROVED / PLANNED

```text
Admin upload
  -> Next.js authorization and media-version completion
  -> PostgreSQL outbox/job record
  -> Redis + BullMQ indexing queue
  -> private face-indexing worker
  -> YuNet -> OpenCV alignment -> SFace 128-D embedding
  -> PostgreSQL + pgvector face index
  -> authorized server-side gallery search
  -> current private gallery media only
```

| Component | Target responsibility | Current status |
|---|---|---|
| Next.js | Admin upload, gallery authorization, consent, result authorization | Implemented foundation; production face-search integration planned |
| PostgreSQL/Prisma | Gallery/media lifecycle, job ownership, audit metadata | Implemented foundation; biometric schema planned |
| PostgreSQL/pgvector | Gallery-scoped 128-D embedding storage and similarity search | Selected; production biometric schema not implemented |
| Redis + BullMQ | Durable queue, retries, pause/resume and recovery | Selected; live production integration not implemented |
| Private indexing worker | Batch detection, alignment, embedding and persistence | Development prototype exists; production worker planned |
| Private object storage | Original and derivative photo delivery | Provider integration/status remains environment-dependent |

PostgreSQL remains the system of record. No database replacement is planned.
Prisma continues to manage ordinary application models; a reviewed, additive
production biometric schema may use a dedicated database schema and pgvector.

## 3. Indexing workflow

1. A completed, authorized media version creates one idempotent indexing job.
2. The worker claims the job with a lease and verifies gallery, media revision,
   deletion state, checksum and model identity before processing.
3. The worker decodes the private original within bounded image limits.
4. YuNet runs the configured detection strategy and deterministic duplicate removal.
5. Every valid detected face is aligned and passed to SFace.
6. Each embedding must be exactly 128 dimensions, finite, non-zero and tied to
   the model ID/version and media revision.
7. Face rows are written transactionally; partial success records which faces
   failed without hiding failures.
8. The job and media-version status become complete, partial, or failed.
9. A replacement or deletion fences old jobs and old embeddings immediately.
10. Search exposes only current, authorized, non-deleted rows in the requested
    gallery and requested model version.

## 4. Reliability and operations

- Unique idempotency key: gallery + media version + model ID + model version +
  indexing generation.
- Bounded automatic retries with durable failure state and manual retry.
- Lease expiry recovery for crashed workers.
- Gallery-level pause/resume without losing completed work.
- Batch processing with bounded concurrency and memory.
- Admin progress: pending, processing, indexed, partial, failed and deleted.
- Metrics: queue depth, indexing latency, detection count, embedding failures,
  retry count, stale-job count and search latency.
- Alerts for queue growth, repeated failures, deletion reconciliation failures,
  and model/version mismatch.

## 5. Proposed biometric persistence boundary

The production design is additive and separate from current Prisma application
models. Proposed records must include:

- gallery ID and media version ID;
- face index and bounding box;
- `vector(128)` embedding;
- model ID/version and artifact reference;
- eligibility, deletion and processing state;
- created/updated timestamps and indexing job reference.

No migration is created by this document. The migration requires review of
foreign keys, indexes, pgvector operator/index choice, deletion behavior,
backup/restore cleanup, and rollback evidence before application.

## 6. Production gates before activation

Before setting `FACE_SEARCH_ENABLED=true` in a production environment:

- production database, pgvector, queue, storage and secrets are provisioned;
- privacy, subject authorization, notice, retention and deletion policy is approved;
- staging indexes authorized non-customer fixtures end to end;
- replacement, deletion, retry, crash recovery and gallery-isolation tests pass;
- real authorized evaluation data establishes accuracy limitations and threshold evidence;
- admin recovery and monitoring procedures are tested;
- rollback disables search without breaking ordinary gallery access;
- a launch decision is recorded.

Until these gates pass, `FACE_SEARCH_ENABLED=false` remains the correct runtime
setting. This is a target architecture approval, not a production readiness claim.
