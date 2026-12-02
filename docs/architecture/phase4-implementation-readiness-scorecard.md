# Phase 4 — Implementation Readiness Scorecard

**Status: NOT READY FOR IMPLEMENTATION — SECURITY FOUNDATION VERIFIED LOCALLY, 2026-12-02**

This scorecard reflects repository evidence and current owner records. “Ready” would mean evidence exists for that area, not production approval. No completion percentage is assigned. Implementation remains unauthorized; `FACE_SEARCH_ENABLED=false`; PR #17 remains open and unmerged.

| Area                  | Status                      | Evidence and remaining gate                                                                                                                                                                                                                                                                |
| --------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Architecture          | **Partially ready**         | Approved logical ownership and withdrawal semantics, integration workflow and current-state audit exist. Identity/no-OTP conflict and implementation authorization remain blockers.                                                                                                        |
| Database              | **Partially ready**         | Logical Prisma ownership, `ai_private`, 128 dimensions, migration ownership and isolation checker are documented. No face structures exist. Target PostgreSQL/pgvector, provisioning, topology, exact indexes, migration DDL and actual environment privileges need verification/approval. |
| AI processing         | **Partially ready**         | Evaluation adapters/engine and isolated tests exist; production app has health routes only. No production model license/provenance/authorization, deployment, resource bounds or authorized real-photo accuracy evidence.                                                                  |
| API security          | **Blocked**                 | Server-to-server signed assertions are approved conceptually. Algorithm, key custody/rotation, assertion lifetime, replay store/expiry, endpoint contracts and production deployment identity are unresolved. No face APIs exist.                                                          |
| Guest experience      | **Requires owner approval** | PIN/QR, optional face consent, opt-in selfie step, gallery-scoped results and desired tab-close expiry are owner-selected preferences, not implemented. Name requiredness and server-side session parameters remain unresolved. The identity model conflicts with no-OTP guest access.     |
| Consent               | **Partially ready**         | Separate optional affirmative consent, independent of gallery-entry consent, and searcher-withdrawal semantics are approved. Final text/version publication, audit evidence retention, identity binding and applicable review remain unresolved.                                           |
| Subject authorization | **Blocked**                 | Individual subject authorization and per-photo eligibility are required. Identity evidence, face-to-subject association, verifier, guardian policy conflict, withdrawal operation and minors exclusion block indexing.                                                                     |
| Deletion              | **Partially ready**         | Exact searcher-vs-subject-vs-gallery semantics and durable idempotent fail-closed orchestration are approved. Retry/alert/operator values, backup expiry, restore reconciliation, completion proof and visitor-subject semantics remain open.                                              |
| Retention             | **Blocked**                 | Data-category principles are approved; exact gallery deadline, replicas/backups, consent/audit evidence periods, legal holds and restore behavior are not.                                                                                                                                 |
| Testing               | **Partially ready**         | Isolated PostgreSQL 18.4 suite: 28 passed. Phase 4 synthetic security reference suite: 32 passed. Full AI-service suite: 266 passed, 4 skipped, 1 warning. Actual target grants, cross-store race, backup/restore, rate-limit/API deployment tests and authorized real-photo validation remain open. |
| Deployment            | **Blocked**                 | AI service evaluation-only boundary is documented; actual production AI service, private network, target DB/extension, queue capability, backups/monitoring/keys and `FACE_SEARCH_ENABLED` deployment values need environment evidence.                                                    |

## Readiness interpretation

- **No area authorizes implementation by itself.** A design label or passing synthetic test is not authorization to create schema/API or process biometric data.
- **Blocking owner decisions:** face-search identity conflict; subject identity/evidence/verifier; guardian/minor policy; final consent notice and retention; gallery/backup retention; deletion operations; visitor deletion relationship; matching semantics; session parameters; final API contract.
- **Blocking technical evidence:** target PostgreSQL/pgvector compatibility and provisioning; actual role-isolation output; key/replay design; queue/worker and private media access; performance/recall benchmarks; deletion/restore rehearsal; deployment configuration.
- **External gates:** model training-data provenance, commercial and redistribution rights, legal/privacy review, production model approval, and authorized accuracy evaluation remain open.

## Decision

**Phase 4 is not ready for actual implementation.** The next safe step is owner review of [the approval checklist](phase4-owner-approval-checklist.md) and technical evidence gathering. Do not create Prisma models, migrations, database structures, APIs or production biometric workflows until separate implementation authorization and prerequisites are documented.

## 2026-12-02 security-foundation verification addendum

The local regression evidence is recorded in [Phase 4 Security Foundation Verification](phase4-security-foundation-verification.md). It demonstrates the isolated checker and synthetic reference contracts only. It does not clear production role, distributed deletion, API, operational, owner-decision, licensing, or accuracy gates; the readiness decision remains **NOT READY**.
