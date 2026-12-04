# Phase 4 — Integrated Face-Search Architecture

**Status:** PROPOSED TECHNICAL INTEGRATION DESIGN — OWNER DECISIONS AND IMPLEMENTATION AUTHORIZATION STILL REQUIRED  
**Scope:** Architecture and readiness only; no schema, migrations, API, or biometric processing is implemented by this document.

This document connects the existing application, the approved logical design, and the planned face-search lifecycle into one implementation view. The [Phase 4 database design proposal](face-search-database-design-proposal.md) remains authoritative for approved design decisions and logical database ownership. The [owner decision register](phase4-owner-decisions.md) is authoritative for unresolved choices. If this integration view conflicts with either, report the conflict; do not infer approval.

`FACE_SEARCH_ENABLED=false` remains required. The gallery PIN and optional face-search experience are owner-selected preferences, not implemented features. PR #17 remains open and unmerged. Phase 4 and Phase 5 implementation are not authorized.

## 1. Architecture at a glance

```mermaid
flowchart LR
    Admin[Photographer / Admin] -->|Existing admin session| Web[Next.js application]
    Guest[Guest browser] -->|Existing signed gallery link| Web
    Web --> Main[(Prisma application database)]
    Web -->|Private media authorization| Storage[Configured media storage]
    Web -->|Signed, scoped assertion after all gates| AI[Internal AI service]
    AI --> AIDB[(PostgreSQL ai_private + pgvector)]
    Queue[Existing selected Redis / BullMQ direction] -. future authorized indexing jobs .-> Worker[Authorized processing worker]
    Worker -->|Scoped internal operation| AI
    Worker --> Storage
    AI -->|Gallery-scoped media IDs only| Web
    Web -->|Reauthorize each media ID| Storage
```

The browser never contacts the AI service or either database directly. Next.js is the authorization gateway and the only component that can turn current application consent, subject eligibility, gallery state, and deletion state into a signed AI assertion. The AI service accepts only authenticated server-to-server operations and stores biometric embeddings only in `ai_private`.

## 2. Existing architecture audit and reuse

This audit is against the checked-out source and documentation. It does not establish that infrastructure is provisioned or connected in production.

| Area                     | Existing source evidence                                                                                                                                                                                                                         | Phase 4 use / gap                                                                                                                                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gallery boundary         | `Gallery`, `GalleryMedia`, `GalleryVisitor`; gallery token contains gallery ID, nonce, token version, and expiry.                                                                                                                                | Reuse gallery ID as the isolation key in every consent, authorization, request, media, job, deletion, and embedding query. Existing signed token remains ordinary gallery access, not personal identity proof.                                                                            |
| Gallery visitor          | `submitGalleryEntry`, `validateGalleryEntry`, visitor repository, and signed HTTP-only access cookie. Current visitor upsert is gallery plus normalized email.                                                                                   | Reuse the visitor only as a gallery-scoped access/contact record. Email/mobile are unverified; email-based reuse does not prove that the current person owns the visitor record. Do not bind face-search consent to contact fields alone.                                                 |
| Entry fields and consent | Current validation requires name, mobile, email, and affirmative gallery-entry consent. `GalleryVisitor.consent` and `consentedAt` represent gallery-entry consent.                                                                              | Preserve the distinction. Email/mobile are required contact fields by owner selection; whether name remains required is unresolved for the future flow. Face-search consent is separate, optional, and unchecked by default.                                                              |
| PIN and QR               | No gallery PIN field/check or QR-generation implementation was found in the inspected Prisma schema and source. Gallery creation currently creates a title; admin page displays a signed gallery link.                                           | Shared six-digit PIN and QR flow are owner-selected but not implemented. Add no assumption that either currently protects a gallery. PIN is shared access control, never identity verification. Storage, hashing, rotation, attempt limits, and delivery are pending technical decisions. |
| Photographer/admin       | Admin authentication, TOTP, sessions, audit events, gallery create/update/revoke/delete actions exist.                                                                                                                                           | Reuse server-side admin authorization and audit conventions for future subject-authorization administration. Current controls do not establish a photographed subject's identity or authority to authorize indexing.                                                                      |
| Media and upload         | Prisma has `GalleryMedia`, `MediaVersion`, `MediaDerivative`, `UploadSession`, `UploadFile`, and media `ProcessingJob` records. Server upload code and storage adapters exist.                                                                   | Existing media-processing records describe photo derivatives, not face-index jobs or subject authorization. Verify actual storage/worker provisioning and publication semantics before connecting face indexing. Do not make media upload imply biometric eligibility.                    |
| Main database            | Current Prisma schema contains gallery, visitor, admin, upload, version, derivative, photo-job, and Trash models. No face-search consent, verified identity, subject authorization, face request, face-index job, or face-deletion model exists. | Main Prisma DB remains the application source of truth. Phase 4 logical models in the design proposal are proposed only.                                                                                                                                                                  |
| AI application           | `ai-service/app/main.py` exposes root and health router only. It has no production face-processing/search endpoints.                                                                                                                             | Do not describe the evaluation API as the production service. Production AI deployment, private networking, service identity, secrets, and storage handoff remain unverified.                                                                                                             |
| Evaluation service       | `ai-service/evaluation/api.py` is a separately isolated loopback evaluation harness with synthetic/controlled fixtures, no database integration, and no production authorization claims.                                                         | Reuse verified YuNet/SFace adapters and processing engine only after separate production approval, model/licensing review, privacy gates, and a production service design. Do not repurpose the harness.                                                                                  |
| AI database              | `ai_private` migration runner and runtime isolation checker exist; no face tables are present. The checker rejects outside-schema table/column/sequence `SELECT` after the security fix.                                                         | Reuse the separate-schema privilege boundary. Actual PostgreSQL/pgvector versions, database topology, extension provisioning, roles, grants, and backup behavior need environment evidence.                                                                                               |
| Queue / worker           | Redis/BullMQ and photo-worker code exist in the repository; architecture labels integrations/deployment as selected/planned pending capability and environment verification.                                                                     | Candidate for durable face-index jobs only after queue lifecycle, worker isolation, storage access, retry, and authorization boundaries are reviewed. Do not add another queue/service by default.                                                                                        |
| Production switch        | No production face-search API path was found; documentation requires `FACE_SEARCH_ENABLED=false`.                                                                                                                                                | No switch is changed. Before any implementation, verify the actual deployment configuration and ensure schema deployment cannot activate search.                                                                                                                                          |

### Current owner-selected guest flow versus current code

The selected target flow is: photographer creates gallery and shared six-digit PIN; guest scans QR, enters PIN, provides name/email/mobile contact, sees optional face-search consent during initial entry, and can continue to the ordinary private gallery without face search. A selfie is collected/processed only after affirmative opt-in. The current code does not implement the PIN/QR gate or face-search consent/selfie steps; its gallery entry instead requires the existing gallery-entry consent and currently requires a name. No OTP or guest account is currently used. The future PIN/access change requires separate implementation authorization and must preserve the existing gallery token, visitor authorization, private media checks, and revocation behavior unless separately redesigned.

## 3. Data ownership and relationship model

The approved logical models and constraints remain in the database design proposal. The following ownership map explains how the records participate together; it does not add physical structures.

| Data                                                                                                                                                                                     | Owner                                                       | Key relationship and rule                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gallery, visitor contact/access, media, consent, identity evidence, subject authorization, authorization evidence, eligibility mapping, operation/deletion orchestration, audit evidence | Main Prisma application database                            | Every child is gallery-scoped. Composite constraints must ensure referenced visitor/media/authorization belongs to the same gallery. Contact visitor IDs are not verified identity.                                                                              |
| Face embeddings and atomic request replay state                                                                                                                                          | Separate PostgreSQL `ai_private` schema                     | Embedding rows use opaque gallery/media/subject-authorization references; no cross-database foreign key. Every read, insert, and delete has explicit gallery scope. `vector(128)` is fixed by the approved design.                                               |
| Raw photos                                                                                                                                                                               | Existing media storage adapters and gallery-scoped delivery | Actual provider, private bucket policy, and production provisioning are environment-dependent and unverified. AI access method is unresolved. No public object URLs or browser-to-AI storage credentials. A media ID is reauthorized by Next.js before delivery. |
| Selfie and query embedding                                                                                                                                                               | AI request memory only                                      | No queue, Prisma row, AI table, object storage, log, analytics, or browser response may persist or disclose them. Discard at success and failure boundaries.                                                                                                     |
| Audit and operation metadata                                                                                                                                                             | Main database only where approved and minimized             | No image, crop, landmarks, embedding, raw PIN, signed assertion, secret, or sensitive search payload in audit/log metadata. Exact retention and per-search event persistence are unresolved.                                                                     |

### Required photo-to-subject eligibility edge

A gallery-level subject authorization alone does not prove that a particular detected face in a particular photo belongs to that subject. Before an embedding can be written, the main application must have an active authorization and an explicit, gallery-scoped association between that authorization and the specific media/face being indexed. The logical design should represent the authorization-to-media eligibility relation (or an equivalently reviewed relation) with its evidence reference, status, and audit trail. Face association method, verifier, evidence, and whether manual review is required remain unresolved. Do not treat detector output, a filename, photographer upload, visitor selfie, or face similarity as that association.

Proposed logical relation, for design review only:

```text
Gallery 1—N GalleryMedia
Gallery 1—N FaceSubjectAuthorization
FaceSubjectAuthorization N—N GalleryMedia through FaceSubjectMediaEligibility
FaceSubjectMediaEligibility -> authorization/evidence review state
AI face_embeddings -> (gallery_id, media_id, subject_authorization_id, model/version)
```

The edge must enforce same-gallery scope. If the mapping is absent, withdrawn, uncertain, or pending, that face is not indexed. The physical model name, evidence payload, association workflow, constraints, and audit retention need review before Prisma DDL.

### Request, job, and deletion records

- **Face-index job:** distinguish from existing derivative `ProcessingJob`. A durable main-database operation record may hold gallery/media/authorization IDs, model version, safe status, attempt metadata, and idempotency key. A queue message should carry opaque operation IDs only, never images, selfies, embeddings, or authorization evidence. Reusing the selected BullMQ path is the preferred option to evaluate; it is not yet an approved deployment decision for face jobs.
- **Face-search request:** request status may be synchronous and transient. Persisting per-search rows creates additional sensitive behavioral data; if required for status/recovery, keep only a minimal opaque request ID, gallery/visitor/consent references, operation status/timestamps, and safe error class. Exact fields and retention are unresolved. Never persist query images, query embeddings, landmarks, match vectors, or unnecessary similarity scores.
- **Deletion request:** main Prisma owns durable request, scope, idempotency, attempt/status, next-attempt, and safe error classification. The approved exact scopes are visitor permission/transient query data, subject authorization, media, and gallery; visitor-subject linkage remains unresolved. Cross-store IDs are opaque and must include gallery scope.
- **AI replay state:** `ai_private.request_replays` uses an atomic unique request ID (`jti`) and expiry metadata. Its lifetime/cleanup period is unresolved. A replayed signed assertion is rejected before inference or deletion side effects.
- **AI deletion blocking:** a durable pending/deleted scope marker or equivalent fail-closed mechanism is needed so in-flight/stale assertions cannot search or recreate data during deletion. The exact representation and search/deletion concurrency protocol are technical design gates; do not assume the current two-table AI design fully solves that race.

## 4. End-to-end workflows

### 4.1 Photographer and gallery preparation

1. Photographer authenticates through the existing admin controls.
2. Photographer creates a gallery. In the selected future flow, creation also sets one shared six-digit PIN. QR generation carries only the gallery link/identifier needed to reach that gallery; it does not contain identity proof or biometric permission. PIN hashing/storage, delivery, reset, lockout/rate limiting, and QR token revocation remain implementation details to resolve.
3. Photographer uploads and publishes media using the approved private-media pipeline. A published photo is not automatically face-searchable.
4. Before indexing, the photographer/operator must establish the subject's identity and authorization, verify evidence under an approved procedure, and establish a gallery-scoped media-to-subject association. The responsibility and procedure are unresolved. Unknown faces are excluded; uncertainty fails closed.
5. Only after all eligibility checks may a durable face-index operation be enqueued. A worker reads the authorized media through a private, server-only mechanism, runs detection/alignment/embedding locally, and submits only authorized 128-dimensional embeddings to `ai_private`. It records safe operation status, not biometric material.

### 4.2 Guest entry and optional search

```mermaid
sequenceDiagram
    participant G as Guest browser
    participant N as Next.js
    participant P as Prisma DB
    participant AI as Internal AI service
    participant V as ai_private
    participant S as Private media delivery

    G->>N: Open gallery link / scan QR
    N->>G: Request shared gallery PIN (future; not implemented)
    G->>N: Submit PIN and contact fields
    N->>P: Validate gallery/PIN and create or resolve visitor
    P-->>N: Gallery-scoped visitor; contact fields are not verified identity
    N-->>G: Ordinary private gallery access
    G->>G: Optional face-search consent (unchecked by default)
    alt Declines
        G->>N: Continue ordinary gallery use
        Note over G,AI: No selfie processing, persistence, or AI assertion
    else Explicit opt-in
        G->>N: Continue to selfie step in initial entry flow
        Note over N,P: Face-search identity model is unresolved; until approved, block processing
        N->>P: Check consent, identity/authorization, gallery, subject eligibility, deletion state
        N->>AI: Signed, scoped request only after every prerequisite is approved
        AI->>V: Search only this gallery and eligible subject/media scope
        V-->>AI: Matching media IDs only
        AI-->>N: Opaque media IDs and minimal safe status
        N->>P: Revalidate gallery, visitor, consent, and deletion state
        N->>S: Reauthorize each media ID within current gallery
        S-->>G: Authorized private photos
        Note over G,AI: Selfie/query embedding discarded; no embedding returned
    end
```

The selfie step is presented only in the optional opt-in branch. Showing an entry-flow step does not itself authorize collection. No selfie bytes may be accepted, decoded, or processed before affirmative face-search consent and the unresolved face-search identity/authorization gate are satisfied. Declining or withdrawing never blocks ordinary gallery access.

### 4.3 Search result semantics

The owner selected **all matching photos within the current gallery**. “Matching” means eligible indexed photos passing a similarity decision, but the production metric, threshold/calibration, model version policy, and false-match acceptance are unresolved. Do not invent a threshold or claim accuracy. Results contain media IDs, not images or embeddings; Next.js rechecks gallery access and retrieves photos through the existing private-media authorization path. Pagination/response-size behavior must preserve the all-matches selection while avoiding unbounded payloads; exact contract is unresolved.

### 4.4 Indexing eligibility order

```mermaid
flowchart TD
    M[Published gallery media] --> A{Active individual subject authorization?}
    A -- no / unknown --> X[Do not index; discard detection data]
    A -- yes --> E{Explicit authorization-to-media/face association?}
    E -- no / uncertain --> X
    E -- yes --> D[Detect faces in memory]
    D --> F[Associate only reviewed eligible faces]
    F --> S[Align and extract 128D SFace embedding]
    S --> V{Consent/authorization/media/gallery still active?}
    V -- no / pending deletion --> X
    V -- yes --> DB[Write scoped embedding to ai_private]
    DB --> J[Record safe job status in application DB]
```

The final eligibility check and write must be race-safe with withdrawal and deletion. Cross-database transactionality is unavailable; the block/tombstone mechanism and concurrency behavior are unresolved technical prerequisites. No detected face data is persisted merely to simplify later review.

## 5. Server-to-server contract architecture

This is a contract outline, not a set of implemented routes. Exact paths, methods, media transport, payload limits, formats, status codes, error names, operation persistence, and versioning remain unresolved under owner decision #12 and environment review.

### Assertion claims already approved

Every internal operation is authorized by a short-lived signed assertion containing issuer, audience, gallery ID, visitor ID, consent ID, verified identity reference, operation, issue time, expiry, and unique request ID. Subject/media eligibility and deletion state must be included or independently enforced through an approved service-side mechanism. The algorithm, key ID/rotation, lifetime, clock skew, replay-record expiry, and verifier library are not selected.

Illustrative claim shape only; placeholders are not values or a final JWT contract:

```json
{
  "iss": "<approved-nextjs-issuer>",
  "aud": "<approved-ai-service-audience>",
  "gallery_id": "<gallery-reference>",
  "visitor_id": "<visitor-reference>",
  "consent_id": "<active-consent-reference>",
  "verified_identity_ref": "<owner-approved-reference-or-unresolved>",
  "operation": "<approved-operation>",
  "iat": "<issued-at>",
  "exp": "<approved-expiry>",
  "jti": "<unique-single-use-request-id>"
}
```

Do not place email, mobile, name, raw PIN, image bytes, embedding, face landmarks, or authorization documents in assertion claims. `verified_identity_ref` cannot be populated from an unverified contact field. No assertion is issued until identity/authorization is resolved.

### Required internal operation families

| Family              | Request scope                                                                                                                                              | Response boundary                                                                                  | Contract gates                                                                                                        |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Health/readiness    | Service identity; no guest biometric claims for liveness. Readiness reports dependency state without secrets.                                              | Generic status only; never disclose DB grants, connection strings, model paths, or exception text. | Network exposure, authentication expectation, dependency detail, and health status semantics.                         |
| Process/index media | Gallery + media + active subject authorization + approved model/version; private media reference or approved byte transfer.                                | Safe operation ID/status/counts; no face crop/landmarks/embedding.                                 | Media transport, limits, supported formats, association evidence, job handoff, idempotency, queue/storage deployment. |
| Search              | Gallery + visitor + active consent/identity authorization; selfie supplied in-memory.                                                                      | Matching gallery-scoped media IDs and minimal match metadata.                                      | Selfie format/limits, threshold/metric, all-results pagination, request sync/async behavior, safe error contract.     |
| Operation status    | Opaque operation ID bound to gallery and authorization.                                                                                                    | State, safe timestamps, safe error class, no biometric payload.                                    | Whether status is persisted, retention, polling limits, caller scope.                                                 |
| Delete/block        | Exact gallery plus one subject authorization, media, or entire gallery; visitor withdrawal is a permission revocation and must not imply subject deletion. | Accepted/completed/pending/failed safe state and correlation ID.                                   | Scope schema, cross-store race handling, idempotency key, retries, backup/replica evidence, completion definition.    |

Example search success envelope, **illustrative only**:

```json
{
  "status": "ok",
  "request_id": "<opaque-correlation-id>",
  "gallery_id": "<current-gallery-reference>",
  "matches": [{ "media_id": "<authorized-media-reference>" }],
  "next_page": "<unresolved-pagination-contract>"
}
```

Illustrative operation status envelope (not an approved schema):

```json
{
  "operation_id": "<opaque-operation-reference>",
  "status": "<queued|running|blocked|retry_wait|completed|failed>",
  "gallery_id": "<gallery-reference>",
  "media_id": "<optional-media-reference>",
  "subject_authorization_id": "<optional-authorization-reference>",
  "error_code": "<safe-allowlisted-code-or-null>"
}
```

Validate allowed scope fields per operation (for example, gallery deletion cannot also include a subject/media selector). The operation-specific request body remains unapproved.

Error responses must be allowlisted and non-identifying. They must not expose raw exception strings, database details, whether a named visitor/subject exists, embeddings, confidence values that are not approved for disclosure, or cross-gallery existence. Fail closed on invalid signature/scope, expired or replayed request, missing consent/identity, ineligible subject/media, pending deletion, rate limit, model/database unavailable, and malformed input. Ordinary gallery access remains independent.

## 6. Deletion, retention, and recovery state

The approved scope semantics are in Decision #13 and the design proposal. This operational state outline does not change them.

```mermaid
stateDiagram-v2
    [*] --> REQUESTED
    REQUESTED --> BLOCKED: persist denial for affected scope
    BLOCKED --> RUNNING: worker claims idempotent request
    RUNNING --> COMPLETED: all required live stores reconciled
    RUNNING --> RETRY_WAIT: recoverable failure
    RETRY_WAIT --> RUNNING: retry due
    RUNNING --> FAILED: manual intervention needed
    FAILED --> RUNNING: authorized replay after correction
```

`BLOCKED`, `RETRY_WAIT`, and `FAILED` all deny affected indexing/search. Retry timing, maximum attempts, alert thresholds, operator ownership, and terminal-state policy are unresolved. “Completed” must not imply backup erasure until the approved backup/replica/restore policy is satisfied and evidenced.

| Trigger                                | Immediate block                                                                | Exact deletion scope                                                                                                             | Data preserved                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Searcher withdraws face-search consent | Deny new assertions for that visitor/consent; discard transient query buffers. | No automatic persistent photo-embedding deletion.                                                                                | Ordinary gallery access and unrelated subject embeddings.            |
| Subject authorization withdrawn        | Block indexing/search for that exact authorization before deleting.            | `gallery_id + subject_authorization_id`.                                                                                         | Other authorization IDs, including other subjects in the same media. |
| Media removed                          | Block indexing/search for exact gallery/media.                                 | `gallery_id + media_id`.                                                                                                         | Same subject embeddings from other eligible media.                   |
| Gallery retention deadline or deletion | Block all face-search operations for gallery.                                  | `gallery_id` only.                                                                                                               | Other galleries.                                                     |
| Visitor deletion                       | Scope remains unresolved under owner decision #14.                             | Never infer subject scope. Use verified relationship only if separately approved; otherwise no subject-vector deletion inferred. | All unrelated authorized subjects.                                   |

Cross-store sequence: commit the main-database denial/deletion request first; refuse new Next.js assertions for its scope; make the AI store atomically block the exact scope before destructive retries; delete idempotently; record safe outcome; reconcile replicas/backups/restores; and only release unrelated scopes. If either database or the reconciliation ledger is unavailable, the affected scope remains blocked. The exact transaction/locking and tombstone protocol must be proven under concurrent search, withdrawal, reindex, retry, and restore tests before implementation.

## 7. Threat model

| Threat / attack scenario                                  | Impact                                                                 | Existing protection                                                                                                   | Required protection before implementation                                                                                                               | Residual risk / evidence                                                                      |
| --------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Shared PIN guessed, copied, or forwarded                  | Unauthorized ordinary gallery access; PIN does not identify a person.  | Signed gallery link, token version, server-side gallery checks. PIN currently absent.                                 | Server-side hash/protected storage, gallery scope, abuse controls, reset/revocation, avoid PIN in logs/QR, preserve link revocation. Values remain TBD. | Shared credential can be intentionally shared; test guessing limits and gallery revocation.   |
| Gallery link or visitor cookie stolen                     | Private photos and visitor-scoped search permission may be misused.    | Signed expiry, HTTP-only, SameSite=Lax, Secure in production; server revalidation.                                    | TLS, minimal exposure/referrer controls, session revocation/expiry, no tokens in logs, reauth/revoke search permission independently.                   | Tab-close cannot be guaranteed; test expiry/revocation and browser restore behavior.          |
| Contact/email reuse impersonation                         | Consent could be attributed to the wrong guest.                        | Gallery-scoped visitor data and signed visitor cookie.                                                                | Resolve face-search identity model; never infer identity from contact, visitor ID, PIN, cookie, surname, or similarity.                                 | Blocking owner decision; no face search authorization until resolved.                         |
| Unauthorized face indexed from a photo                    | Biometric processing without the subject's valid authority.            | Individual authorization requirement; unknown faces must be excluded.                                                 | Explicit per-media face-to-subject eligibility, verified evidence, reviewer responsibility, minors policy, fail-closed index gate.                      | Procedure and guardian UX conflict require owner/privacy/legal review.                        |
| Search consent used as subject authorization              | Other people in the same photo get indexed.                            | Separate consent and subject authorization in approved design.                                                        | Independent checks and database references; tests with mixed authorized/unknown faces in one photo.                                                     | Face association errors remain possible; require review and correction path.                  |
| Browser calls AI directly or AI service exposed publicly  | Bypass gallery/consent checks and expose biometric operations.         | Evaluation harness is loopback-only/network-isolated; production AI routes absent.                                    | Private server-to-server network, authentication at each route, no CORS-as-auth, no browser credentials, deployment firewall and penetration test.      | Runtime topology not verified.                                                                |
| Forged, stale, or replayed signed assertion               | Unauthorized search/index/delete, repeated work.                       | Approved claims; evaluation harness is separate.                                                                      | Approved signing/key lifecycle, audience/issuer/expiry validation, atomic shared `jti` replay check, one-time operation scope, clock tests.             | Algorithm/lifetime/replay retention unresolved; test concurrent replay, rotation, compromise. |
| Cross-gallery query/filter omission                       | One gallery exposes another gallery's photos or embeddings.            | Existing gallery-scoped media retrieval; proposed embedding gallery key.                                              | Parameterized mandatory gallery predicate in every AI query; composite constraints; negative tests for search, status, and deletion.                    | ANN plan can complicate filters; inspect query plans and adversarial tests.                   |
| AI DB role can read application schema                    | Visitor/media/contact data exposure.                                   | Isolation checker and regression tests include outside-schema table/column/sequence reads, inherited/SET ROLE/PUBLIC. | Verify actual roles/grants, CI checker, runtime has only intended ai_private privileges, TLS/network boundary.                                          | Target role/environment not inspected; require evidence in target.                            |
| Embedding/database compromise                             | Irreversible exposure of biometric-derived identifiers.                | Separate schema, restricted runtime role, 128D records, no browser embedding output.                                  | Encryption, admin access, backup control, key management, audit/alerting, minimum metadata, incident response, deletion.                                | Embeddings remain sensitive even without names; production legal/compliance gate.             |
| Selfie/query data logged, swapped, or persisted           | Sensitive biometric data retained or linked to wrong user.             | Evaluation harness filters outputs/logging and uses memory.                                                           | Production request-body/access-log suppression, bounded streaming, no temp files/queues/traces, buffer cleanup and payload-redaction tests.             | Runtime/framework instrumentation must be audited.                                            |
| Withdrawal races with in-flight search or reindex         | Results after withdrawal or embeddings recreated after deletion.       | Next.js must stop new assertions; durable deletion orchestration approved.                                            | Atomic AI block/tombstone, scope locks/recheck, idempotency, deny pending/failed scopes; resolve concurrency protocol.                                  | Cross-database race remains a blocker until stress-tested.                                    |
| Deletion job failure or backup restore resurrects vectors | Withdrawn data remains searchable or is falsely reported deleted.      | Main DB is deletion orchestrator; exact-scope deletion approved.                                                      | Retry state, alert ownership, tombstone replay before readiness, backup/replica expiry proof and restore reconciliation.                                | Schedules/completion semantics unresolved.                                                    |
| Search abuse / resource exhaustion / threshold probing    | Service load, privacy inference, repeat scraping.                      | Isolated evaluation limits; no production API.                                                                        | Per-gallery/visitor/server rate controls, payload/concurrency ceilings, pagination, abuse detection, no detailed scores, operational monitoring.        | Numeric limits and runbooks unresolved.                                                       |
| Model artifact or supply-chain tampering                  | Wrong model behavior, malicious artifact, provenance/licensing breach. | Pinned evaluation source, checksums, ONNX validation, evaluation-only manifest.                                       | Production artifact approval, dependency/image provenance, model license/provenance/legal review, signed deployment provenance.                         | SFace training-data provenance and production rights remain unresolved.                       |
| Admin misconfiguration or insider access                  | Unauthorized subject authorization or deletion.                        | Admin auth/MFA/session/audit foundations.                                                                             | Least-privilege authorization workflow, evidence access minimization, dual review only if owner approves, immutable minimal audit.                      | Who verifies subject/guardian evidence remains unresolved.                                    |

## 8. Performance and operational design

- Keep the single-photographer architecture. Reuse existing private media, database, and selected queue/worker direction where it passes environment and isolation review; do not add a second queue, SaaS tenant model, or public AI gateway by default.
- Photo indexing is a bounded background operation after media publication and subject/media eligibility. Queue IDs and statuses only; fetch original privately in the worker. Apply bounded concurrency so uploads, derivative jobs, and face inference cannot exhaust CPU/memory. Exact worker sharing, concurrency, payload/body ceilings, and retry values are unresolved.
- Search is synchronous only if inference and database query fit an approved contract/operational objective; otherwise use an opaque operation ID and status lookup. This is not selected. Do not persist a selfie or embedding to obtain asynchronous behavior.
- Baseline query uses exact parameterized `gallery_id`, active authorization/media eligibility, model ID/version, and approved similarity ordering. Existing B-tree scope indexes are for relational filtering. ANN index family/operator/parameters are unresolved and may only follow representative synthetic benchmarks and target pgvector verification.
- Measure end-to-end latency by stage (decode/validation, detection, alignment/embedding, vector query, authorization/media retrieval), queue age, job retries, failures, and deletion lag. Metrics contain no images, identity fields, landmarks, embeddings, raw PIN, JWT, or raw exception text.
- Do not claim a latency objective, recall, false-match rate, or recognition accuracy without an approved target and corresponding authorized evidence. Synthetic vector performance is not biometric accuracy.
- Monitor AI readiness, database connection/isolation failures, queue depth/age, blocked deletion scopes, retry backlog, restore reconciliation, and failed authorization attempts. Alert threshold, on-call owner, retention, and operational runbooks remain unresolved.

## 9. Migration and deployment sequence

Migration ownership and rollback rules in the database proposal remain authoritative. Integrated dependency order:

1. **Owner/privacy gates:** resolve face-search identity; subject evidence/verifier; minor/guardian policy conflict; final notice and audit retention; gallery/backup retention; deletion operator/retry; API security values and contracts. `FACE_SEARCH_ENABLED` remains false.
2. **Environment evidence:** identify actual main/AI database topology and versions, TLS/network paths, pgvector availability/version/owner, role grants, secret store, backup/restore configuration, queue/worker deployment, and media-storage access. No production connection was made in this audit.
3. **Logical/physical review:** review proposed media-eligibility relation, consent/verification/authorization tables, operation/deletion metadata, AI embedding/replay/block state, composite gallery integrity, indexes, write ownership, and generated DDL. Keep Prisma and AI SQL migration ownership separate.
4. **Migration safety:** verify existing migration status/checksums; snapshot and restore-test both databases; provision pgvector separately as administrator; apply additive main Prisma migrations first; apply only qualified AI SQL migrations with dedicated migrator; never run AI migrations at FastAPI startup.
5. **Synthetic verification:** test role isolation (including all outside-schema SELECT grants), embedding dimension, cross-gallery isolation, authorization eligibility, consent revocation, replay, delete/reindex races, retries, backup restore/tombstone replay, and rollback/recovery. No real photographs.
6. **Service-only gates:** implement internal API after separate authorization, isolated deployment/network, signed assertions, key rotation, request limits, observability redaction, and fail-closed readiness. Evaluation harness remains separate.
7. **Production gates:** independent privacy/legal, licensing/provenance, threat-model, authorized real-photo validation, error-rate/accuracy thresholds, operational ownership, backup/deletion, and explicit production approval. A database migration or API deployment alone never enables face search.

**Rollback:** Before any face records exist, owner-reviewed removal of unused additive structures may be considered after dependency and migration-ledger review. Once consent, authorization, job, deletion, or embedding records exist, prefer a forward corrective migration and preserve append-only evidence. Keep affected scopes blocked, restore only from verified backups, replay deletion tombstones, and reconcile both databases before considering recovery complete. No automatic Prisma down migration or rewritten applied SQL migration is assumed.

## 10. Verification and production-readiness gates

| Gate                              | Evidence required                                                                                                                                                                      | Current state                                                                                                          |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Guest entry and gallery isolation | PIN/QR implementation audit; PIN cannot establish identity; ordinary gallery works with face search declined; existing gallery token/cookie/media authorization regression tests.      | PIN/QR and face-search UX are not implemented; existing gallery entry is implemented but differs from selected target. |
| Identity and subject authority    | Owner-approved face-search identity method compatible with no-OTP guest flow; evidence and verifier; explicit media/face association; minor/guardian resolution; withdrawal procedure. | Blocking decisions; no biometric processing authorized.                                                                |
| Consent                           | Immutable approved notice, unchecked optional opt-in, separately recorded grant/withdrawal, append-only event, no dependence on gallery-entry consent.                                 | Logical design only; notice and audit retention unresolved.                                                            |
| Database isolation                | Exact environment/version/grants; runtime outside-schema SELECT denial; proper ai_private grants; Prisma/AI migration evidence and recovery rehearsal.                                 | Checker code/tests exist; actual deployment target and grants unverified; no Phase 4 tables.                           |
| AI contracts and auth             | Approved schemas/errors/limits; key algorithm/rotation/lifetime/replay policy; private network; browser denial; security tests.                                                        | No production API; essential contract/security parameters unresolved.                                                  |
| Search behavior                   | Exact gallery isolation, only authorized subjects/media, all matching results, result reauthorization, approved metric/threshold and false-match policy.                               | No production search; threshold/accuracy unverified.                                                                   |
| Deletion and retention            | Exact-scope idempotent behavior, pending/failed block, retries/alerts/operator, backup/restore reconciliation, completion evidence.                                                    | Decision #13 semantics approved; visitor deletion #14 and operational values remain unresolved.                        |
| Model and legal readiness         | Production model provenance/licenses, commercial use rights, approved use and retention, authorized photo evaluation and documented accuracy/bias/error thresholds.                    | SFace provenance/commercial-production approval and authorized real-photo validation remain open.                      |
| Operations                        | Named owners, dashboards/alerts, incident runbooks, restore evidence, rate limits, SLOs and capacity tests.                                                                            | Not finalized; no production operation authorized.                                                                     |

No acceptance threshold is assigned where the owner or environment has not supplied one. Passing synthetic integration tests cannot close real-world accuracy or legal review.

### Required verification suite before any production gate review

- **Schema and migration:** gallery/visitor/media/authorization composite ownership, eligibility uniqueness/cardinality, active-consent constraints, append-only consent/audit events, deletion scope checks, migration ownership/order/checksums, migration failure recovery, and backup restore.
- **Guest and consent:** shared PIN is gallery-scoped and never personal identity proof; no OTP/password/account in the selected guest flow; email/mobile are required contact only; name requiredness follows its unresolved decision; consent is optional/unchecked and distinct from `GalleryVisitor.consent`; decline has no selfie upload/network request and preserves ordinary gallery access; selfie is discarded on success, failure, timeout, and cancellation.
- **Identity and indexing:** unknown/unauthorized face exclusion; mixed authorized and unauthorized subjects in one image; missing/ambiguous media association fails closed; withdrawal during queued/running work; reindex cannot recreate a withdrawn scope; minor/guardian policy tests only after an approved policy exists.
- **Search and API authorization:** browser cannot reach internal AI operations; invalid signature/issuer/audience/expiry/scope rejected; stale consent and deletion state rejected; replay and concurrent replay rejected; gallery A cannot read/delete/search gallery B; every returned media ID is reauthorized by Next.js; all matching eligible media returned under the eventual pagination contract.
- **Numerical/model behavior:** 128-dimensional finite embeddings and approved model IDs; synthetic vector query/operator/index tests; authorized real-photo false-match/false-non-match measurement only after separate photo authorization and an approved protocol. Evaluation fixtures do not establish production accuracy.
- **Deletion and recovery:** exact subject/media/gallery scopes; searcher withdrawal does not delete persistent subject embeddings; unrelated same-photo subjects survive; pending/failed deletion blocks; retries are idempotent; concurrent search/delete/reindex is serialized or denied; restore replays deletion blocks before readiness; completion evidence matches backup policy.
- **Operations and abuse:** rate limits, body/concurrency bounds, PIN guessing controls, safe error responses, log/trace redaction, queue age/failure alerts, deletion alert routing, service/database outage behavior, capacity and latency measurements. Alert thresholds and SLO values remain unapproved until owner/environment decisions supply them.

## 11. Dependency map and implementation readiness

```mermaid
flowchart TD
    O[Owner identity, subject, guardian, notice, retention decisions] --> L[Finalize logical/physical data contracts]
    E[Database/provider/version/pgvector/role evidence] --> L
    S[Storage, queue, worker and private network evidence] --> I[Authorized indexing and internal service]
    L --> M[Separately authorized additive migrations]
    M --> I
    O --> G[Guest consent and authorization gateway]
    L --> G
    G --> I
    I --> T[Synthetic security, isolation, deletion and recovery tests]
    T --> P[Privacy/legal/licensing and authorized validation gates]
    P --> A[Separate production approval]
    A --> F[Feature activation decision; currently false]
```

Implementation dependencies are identifiable but not all resolved. The critical blocking dependencies are the face-search identity model; subject-to-face evidence and verifier; minor/guardian policy conflict; notice/audit and retention periods; physical database/provider capabilities; indexing/search/delete API contracts and signing/replay values; deletion race/recovery mechanism; vector metric/index and benchmark goals; and production model/legal/accuracy approval. Therefore Phase 4 is **NOT implementation-ready**. The architecture is a review package only; implementation remains unauthorized.

## 12. Owner decisions and technical recommendations

The exact approval questions and recommended options remain centralized in [phase4-owner-decisions.md](phase4-owner-decisions.md). In particular:

- Decision #1: no OTP, password, or guest account in selected ordinary gallery entry; contact fields and shared PIN do not verify identity. The optional face-search identity/authorization model remains unresolved.
- Decision #4: the previously approved requirement is verified guardian authorization for minors. A later preference against guardian-specific consent UX is in conflict with that requirement. This is a blocking owner/privacy/legal decision. Until resolved, do not index minors' faces; do not infer guardian authority or silently remove guardian authorization.
- Decision #12: internal API contract and authorization schemas remain proposed, with examples above illustrative only.
- Decision #13 remains owner-approved with separate searcher and subject withdrawal scopes.
- Decision #14 visitor deletion and verified visitor-subject relationship semantics remain unresolved.
- Decision #15 desired tab-close expiry remains best effort; retain server-side expiry/revocation safeguards, without a claim of guaranteed tab-close detection.
- Decision #16 shared six-digit PIN per gallery remains owner-selected; its technical protections and current non-implementation are explicit.

The following are technical recommendations, not owner selections: use gallery-scoped opaque IDs and composite integrity; keep request payloads and embeddings out of queues/logs; use atomic shared replay protection; fail closed on deletion blocks; benchmark exact filtering before ANN; and reuse the selected queue only after verifying worker isolation/capability. No numeric limit, PostgreSQL/pgvector version, retention duration, signing algorithm, assertion lifetime, similarity threshold, or performance SLO is invented here.
