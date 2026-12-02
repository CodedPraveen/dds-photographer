# Phase 4 — Security Foundation Verification

**Date:** 2026-12-02
**Status:** Local security foundation implemented and tested; production Phase 4 remains unauthorized and not ready.
**Branch:** `SFace-inte`
**Data scope:** Synthetic test data only. No customer/visitor photos, embeddings, or production database were used.

## Implemented

### Database role isolation

`ai-service/app/db/connection.py` now includes effective and SETtable role ownership checks for protected relations in `ai_private`, and rejects runtime `TRIGGER`, `TRUNCATE`, and `REFERENCES` privileges on protected relations. Existing outside-schema restrictions remain in place for schema creation/ownership, table and column reads, sequence access, write privileges, database privileges, and elevated roles. The migration runner continues to require the configured migrator identity and `ai_private` CREATE while applying the same outside-schema restrictions.

The isolated regression suite includes runtime-owned tables, sequences and views; PUBLIC schema/object grants; direct, inherited and `SET ROLE` access; outside-schema table/column/sequence SELECT; writes and ownership; valid runtime USAGE and DML; valid migrator CREATE; and an invalid migrator outside-schema SELECT grant.

### Assertion resource binding reference

`ai-service/app/security/assertions.py` supplies a reusable testable validator with an injected signature verifier. It checks issuer, audience, issue/expiry time, request ID/JTI, gallery, visitor, consent, verified identity reference, operation, media, subject authorization, authorization generation and idempotency key. It rejects undeclared body fields so a caller cannot consume unbound values. Its in-memory replay ledger rejects repeated request IDs and conflicting retries, and recognizes an identical operation retry.

This module intentionally does not choose a production signing algorithm/key manager or durable replay/idempotency store. It is not wired to an HTTP endpoint or current authorization records.

### Authorization generation and deletion reference

`ai-service/app/security/reference_store.py` is a SQLite synthetic prototype, not a production database design or migration. It uses gallery-scoped composite keys and constraints for synthetic gallery, visitor, identity, consent, media, subject authorization, eligibility, jobs, embeddings, search requests and deletion requests. Search requests require the exact active consent and identity reference. Searchable result IDs exclude media with pending deletion. Deletion idempotency keys are bound to gallery and scope. Index leases carry the current authorization generation; commit also verifies the job's exact gallery, media, subject authorization and generation binding. Withdrawal invalidates that generation and cancels active work. A stale or resource-substituted worker cannot commit. Pending deletion blocks affected searches; deletion can be retried idempotently; persisted inactive/generation state prevents reindexing after reopening the reference store.

This validates deterministic local behavior only. It does not prove distributed ordering across Prisma and AI PostgreSQL, a transactional outbox, races across independent stores, or backup/replica restore handling.

### Multi-face authorization contract

`ai-service/app/security/multi_face.py` applies a separate authorization decision to each synthetic detection. Only explicitly authorized detections reach the injected processor. Unknown, unauthorized, pending and minor detections are skipped; a per-detection processing exception does not stop other detections. This is not a face identity procedure and is not connected to media ingestion or embedding persistence.

## Test coverage and results

Executed using the installed PostgreSQL **18.4** server, initialized as a disposable UTF-8 cluster on loopback. No Docker was available/used. The cluster was stopped after each run.

- PostgreSQL database isolation tests: **28 passed**.
- Full `ai-service` pytest suite with the isolated database URL: **266 passed, 4 skipped, 1 warning**.
- The warning is the installed Starlette `TestClient` deprecation notice regarding `httpx`/`httpx2`.
- The five skips are conditional tests from the existing suite; no new skip was used to mask a failure.
- Security reference suite is included in the full suite; its **32 synthetic tests** passed in the focused run.
- No real-photo accuracy, biometric inference, deployment grants, production database, endpoint, or persistent embedding behavior was tested.

## Finding disposition

| Finding | Local disposition | Evidence | Remaining blocker |
| --- | --- | --- | --- |
| Outside-schema SELECT privilege gap | Fixed/tested | Direct table/column and sequence grants, PUBLIC, inherited and SET ROLE covered in PostgreSQL suite. | Verify provisioned grants and selected target version. |
| Runtime owns objects / excessive privileges inside `ai_private` | Fixed/tested | Table/sequence/view ownership and runtime TRIGGER cases rejected; valid runtime usage/DML and migrator CREATE accepted. | Verify actual roles and grants; keep runtime separate from migrator. |
| Assertion body resource substitution/replay | Reference validator tested | Gallery/media/subject/operation/expiry/replay/payload substitution, unknown-field rejection and identical retry tests. | Production signer, durable idempotency/replay, current authorization checks and endpoint integration absent. |
| Indexing/deletion race | Synthetic local fence tested | Generation invalidation, exact job/media/subject binding, stale or substituted worker rejection, pending subject/gallery/media deletion filtering, exact active consent, gallery-bound idempotency, retry and recovery tests. | Cross-database atomicity/outbox/fencing protocol, restore reconciliation and deployment tests absent. |
| Gallery isolation | Synthetic constraints tested | Cross-gallery foreign-key and scoped operation tests. | No production Prisma/SQL constraints, service queries or media reauthorization are implemented. |
| Per-face authorization | Synthetic contract tested | Zero/multiple detections, unknown/unauthorized/minor/pending and partial failure cases. | Subject identity/evidence, real media decoder and production indexing path remain unresolved. |

## Remaining P1/P2 and approval gates

- Owner identity and subject authorization decisions remain unresolved, including how a subject is identified, accepted evidence, who verifies it, and guardian authorization. Minor faces remain excluded; no test authorizes indexing minors.
- Production API contracts, signing/key management, assertion lifetime, durable replay storage, request limits and rate limiting remain unresolved.
- Gallery retention deadlines, backup/replica expiry, deletion retry/alerts/operator ownership and completion evidence remain unresolved.
- PostgreSQL/pgvector production target, provisioning, extension ownership, vector index/metric choice and benchmarks remain unselected/unverified.
- Model provenance and commercial/redistribution rights remain open; SFace training-data provenance is unresolved. No production licensing approval is claimed.
- Actual private media delivery, worker/queue deployment, role grants, backup/restore and integration with current gallery authorization were not exercised.
- `FACE_SEARCH_ENABLED=false`. No production biometric schema, API, migration or search activation was created. Separate implementation authorization is still required.

## Verification scope limits

The local reference code demonstrates narrow rules that can later be translated into approved implementations; it is not itself production-ready security. In particular, the SQLite store collapses state into one local transactional store and therefore cannot establish cross-database consistency. The assertion verifier is injected and its replay ledger is process-memory only. The multi-face helper accepts decisions from a caller and does not establish identity or authorization evidence.

No production database structures or endpoints were created, no real biometric data was processed, and no later phase was started.
