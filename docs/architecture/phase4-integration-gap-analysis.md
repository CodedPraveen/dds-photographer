# Phase 4 — Integration Gap Analysis

**Audit date:** 2026-12-02
**Status:** Read-only integration analysis; no production face-search path exists.

This document maps existing gallery/media processing to the proposed SFace design. It does not authorize code, schema, API, storage, queue, or biometric work. See [independent audit](phase4-independent-architecture-audit.md), [security findings](phase4-security-findings.md), and [owner decisions](phase4-owner-decisions.md).

## Current application paths

| Flow                  | Existing implementation                                                                                                                                                                                                                                                                        | Face-search gap / risk                                                                                                                                                                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guest entry           | `src/features/private-gallery/server/actions.js:9-50` validates contact fields and gallery-entry consent, resolves signed gallery token, upserts a gallery visitor, then creates access cookie.                                                                                                | No PIN/QR, face-search consent, selfie, identity proof or AI call. Email-based visitor upsert is not verified identity. The selected face-search opt-in must be a separate record and cannot reuse `GalleryVisitor.consent`.                                         |
| Visitor authorization | `gallery-access.js:99-125` checks signed access token type, gallery ID, visitor ID and expiry, then reloads visitor and confirms the same gallery and entry consent.                                                                                                                           | This is gallery access only. It has no consent withdrawal/revocation record beyond the visitor row and no per-visitor face-search permission.                                                                                                                        |
| Media retrieval       | `src/app/gallery/[token]/media/[mediaId]/route.js:69-95` resolves gallery token, finds media in that gallery's loaded `gallery.media`, checks visitor for non-cover media, and downloads via storage adapter.                                                                                  | Good current gallery boundary. Future AI results must be media IDs only and reauthorized here/through an equivalent server-side check; never return object keys or URLs from AI. Current media route does not check subject authorization (not its current purpose). |
| Photo upload/storage  | `src/features/admin/server/complete-upload.js` verifies R2 object/session metadata and creates gallery media records. Storage adapters for Supabase and R2 exist. Current gallery media default is Supabase in Prisma; R2 production provisioning remains unverified per storage architecture. | Upload/publication is not subject consent. A published photo cannot automatically be indexed. Need source-provider, private worker fetch and access controls verified before AI processing.                                                                          |
| Photo queue/worker    | `src/lib/queue/photo-processing.mjs` and `photo-worker.mjs` define BullMQ queue/worker scaffolds; Prisma `ProcessingJob` is tied to `MediaVersion` for derivative processing. Storage architecture says actual worker jobs/deployment remain planned/unverified.                               | Do not attach face indexing to derivative completion or reuse its job status semantics. Face indexing needs separate authorization snapshot, durable idempotency and revocation fence.                                                                               |
| AI processing         | `ai-service/evaluation/engine.py:50-112` checks isolation, runs one-face pipeline and returns an in-memory embedding; evaluation API is isolated.                                                                                                                                              | Production `ai-service/app/main.py` has root/health only. There is no production model load, processing API, query API or embedding persistence. Evaluation authorization is not identity/consent.                                                                   |
| AI database           | `ai-service/migrations/` contains README only; runtime isolation checker and migration runner exist.                                                                                                                                                                                           | No face table, query, grant or cross-database reference is enforceable. Actual PostgreSQL/pgvector target and grants are unverified.                                                                                                                                 |

## Integration findings

### I-01 — Current service contract cannot authorize resource IDs merely by gallery scope

- **Severity:** P1 before internal API implementation.
- **Evidence:** Approved assertion fields in the database proposal contain gallery/visitor/consent/identity/operation/timing/unique request references. The proposed API body separately supplies media, subject authorization, eligibility and operation IDs. AI DB has no FK to Prisma records.
- **Attack/failure scenario:** A generic gallery-scoped assertion is used with substituted body IDs for a different media or authorization record. If the AI service does not read authoritative authorization state, it acts as a confused deputy even though the gallery claim is valid.
- **Impact:** Wrong photo can be indexed/deleted/searched, or cross-gallery data may be accessed if gallery scope itself is also mismatched.
- **Recommended fix:** Bind exact target IDs or canonical request digest in signed claims and/or have AI consume a one-time operation ID whose authoritative main-DB eligibility was checked. Every AI query must independently constrain the claimed gallery and deletion fence.
- **Required tests:** Alter target ID/body after signing; cross-gallery IDs; stale subject/consent; wrong operation; duplicate `jti`; all must fail before media access/inference/DB mutation.
- **Owner approval:** Security review and contract revision; no inference about identity. Exact API remains unapproved.

### I-02 — No structurally enforced same-gallery relationship for proposed face records

- **Severity:** P1 before schema implementation.
- **Evidence:** Existing parent records use single-column IDs; future face records do not exist. The proposed blueprint says composite constraints are required but its illustrative snippets are not executable relations and don't itself demonstrate generated DDL.
- **Attack/failure scenario:** Main DB row points to media from gallery A and subject authorization from gallery B, each valid independently; AI request then persists under one claimed gallery.
- **Impact:** Cross-gallery indexing, deletion, or search result leakage; ambiguous ownership.
- **Recommended fix:** Introduce parent composite unique keys and composite FKs for gallery+child IDs in Prisma; require gallery ID in all AI PK/unique/query scopes. Generate and review actual SQL before use.
- **Required tests:** DB rejects mixed-gallery relation; API body substitution rejects; AI selection/deletion queries cannot return/affect other gallery.
- **Owner approval:** Physical schema implementation requires separate authorization and security review.

### I-03 — Authorization assertions need revocation/freshness semantics

- **Severity:** P1 before API implementation.
- **Evidence:** Owner approves short-lived signed assertions and replay checks, but lifetime, replay retention, state refresh and exact claim set remain unresolved. Subject/consent may be withdrawn after issuance. AI service has no current production auth.
- **Attack/failure scenario:** Assertion issued while consent/subject authorization active remains valid after withdrawal; an in-flight or delayed operation proceeds after the state changed.
- **Impact:** Search or indexing continues after withdrawal; deletion may be undone. Short expiry alone does not resolve in-flight inference.
- **Recommended fix:** Check revocation generation/state at operation start and atomically at final write/search commit, with AI-side exact-scope blocks. Keep per-resource generation in signed operation or lookup; reject stale generation.
- **Required tests:** Withdraw after issuance, during inference, before result, and before write; all affected operation results/embeddings are blocked or discarded.
- **Owner approval:** Broad immediate revocation semantics are approved; technical consistency protocol and operational parameters require approval/review.

### I-04 — Existing photo worker and storage cannot be assumed production-ready for AI

- **Severity:** P1 integration prerequisite.
- **Evidence:** Storage architecture distinguishes implemented adapters from R2 provisioning and a planned worker; current photo-processing queue is derivative-oriented. No AI service-to-storage credential or private object transfer exists.
- **Attack/failure scenario:** AI worker receives public object URL, unrestricted storage credentials, or a stale object after gallery/subject revocation; queue payload accidentally contains image or embedding.
- **Impact:** Photo disclosure, unauthorized indexing, secrets spread into Redis, retries retaining sensitive payloads.
- **Recommended fix:** Verify actual private provider and worker boundary; worker obtains one authorized object server-side with least-privilege credentials, no public URL. Queue contains only opaque job ID. No selfie/query image is queued. Recheck authorization before fetch and before embedding commit.
- **Required tests:** Storage access denied for wrong gallery; credential scope; queue payload allowlist; object deletion/revocation during processing; network isolation and logs/metrics scan.
- **Owner approval:** Provider, deployment, and implementation gates require explicit approval/evidence.

### I-05 — Result retrieval has a safe existing path that must not be bypassed

- **Severity:** P2 integration requirement.
- **Evidence:** Current private media handler performs gallery lookup and visitor authorization before returning storage content.
- **Attack/failure scenario:** AI returns storage key or stale media ID and Next.js streams it without resolving current gallery membership/publication state.
- **Impact:** IDOR or stale-access disclosure, including after gallery/visitor revocation.
- **Recommended fix:** AI returns media IDs only. Next.js performs current authorization and delegates to the existing private route. Use generic 404; `no-store`; do not expose similarity score unless approved.
- **Required tests:** Foreign ID, unlisted/trashed media, revoked token, invalid visitor, cover-only rule and missing object all fail closed.
- **Owner approval:** API contract needs approval; existing private gallery semantics remain authoritative.

## Required end-to-end scope invariant

For every operation, one gallery scope must be consistently bound across: signed assertion → operation/job → gallery media → subject authorization and eligibility → AI embedding primary key/query → deletion block → AI result media ID → current Next.js authorization → private object retrieval. Any missing or mismatched scope fails closed. Cross-database IDs cannot be enforced by FK, so signed resource binding and application checks must be paired with AI query predicates and observable tests.

## Compatibility with approved media pipeline

The approved photo pipeline is for storage validation, metadata/derivatives and private delivery. Face detection, embeddings, guest matching and biometric processing are explicitly deferred from that pipeline. The existing `ProcessingJob` is not a face-job model. A separate face-index lifecycle may consume published media only after individual subject authorization and explicit media-to-subject eligibility; photo upload, image presence, gallery-entry consent, or derivative readiness is insufficient.
