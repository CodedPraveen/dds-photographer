# Phase 4 — Face Search Architecture & Database Design

**Status:** DESIGN DECISIONS APPROVED — IMPLEMENTATION NOT YET AUTHORIZED
**Project:** DDS Photographer Website  
**Implementation branch:** `SFace-inte`  
**Baseline commit:** `55541b1`  
**Pull request:** #17 — remains open and unmerged  
**Scope:** PostgreSQL + pgvector, identity verification, consent, retention, deletion, service security, and synthetic testing.

> **DESIGN DECISIONS APPROVED — IMPLEMENTATION NOT YET AUTHORIZED**
>
> Owner approval recorded in the project conversation on 2026-11-30 applies to the decisions stated in this document. It does not authorize Prisma or SQL migrations, database structure creation, API implementation, real-photo indexing, or production activation.

> Unspecified durations, limits, algorithms, versions, operational thresholds, and evidence procedures remain unresolved. This document does not silently choose values for them.

---

## 1. Purpose

Phase 4 introduces the database and service architecture required for optional, gallery-scoped face search.

The intended guest experience:

1. A guest opens their private gallery using the existing gallery-access flow.
2. The guest can optionally choose to use face search.
3. The guest completes a separate identity-verification step.
4. The guest reviews a dedicated face-search notice and explicitly grants consent.
5. The guest submits a selfie for temporary, in-memory processing.
6. The system searches only authorized face records belonging to that gallery.
7. Matching photo IDs are returned through the existing private-gallery authorization flow.

Face search must remain optional. Declining or withdrawing consent must never prevent ordinary gallery access.

### Non-goals

Phase 4 does not authorize:

- Public face recognition or searching across galleries.
- Searching photographs belonging to another gallery.
- Indexing every face found in uploaded photographs.
- Persistent storage of guest selfies.
- Production use of the evaluation-only SFace service.
- Multi-tenant SaaS architecture.
- Production face-search activation before privacy, licensing, provenance, and accuracy approval.

---

## 2. Existing architecture and constraints

The following are existing repository behaviors, not proposed features.

| Area               | Current behavior                                                           |
| ------------------ | -------------------------------------------------------------------------- |
| Gallery            | `Gallery` is the gallery ownership boundary.                               |
| Media              | `GalleryMedia` belongs to one gallery.                                     |
| Visitor            | `GalleryVisitor` belongs to one gallery.                                   |
| Visitor uniqueness | Unique constraint on `[galleryId, email]`.                                 |
| Gallery entry      | `submitGalleryEntry` validates visitor details and gallery-entry consent.  |
| Visitor reuse      | `upsertGalleryVisitor` reuses a record by gallery ID and normalized email. |
| Access             | A signed, gallery-scoped visitor cookie grants access.                     |
| Main database      | Managed through Prisma.                                                    |
| AI database        | Separate PostgreSQL `ai_private` schema.                                   |
| AI migrations      | Standalone SQL migrations; never Prisma migrations.                        |
| AI runtime         | Restricted database role with schema-level privilege checks.               |

### Important identity limitation

The current visitor entry process does not verify ownership of the submitted email address.

A person can submit an email already associated with an existing visitor record. The repository may then update and reuse that record.

Therefore:

**A `GalleryVisitor.id` alone cannot establish who granted face-search consent.**

The existing `GalleryVisitor.consent` and `consentedAt` fields must remain exclusively associated with gallery-entry consent.

References:

- `docs/design-system/architecture/02-database-erd.md`
- `docs/design-system/architecture/11-api.md`
- `src/features/private-gallery/server/prisma-gallery-repository.js`
- `src/features/private-gallery/server/actions.js`
- `ai-service/migrations/README.md`
- `docs/product/PRIVATE_GALLERY.md`

---

## 3. Approved target architecture — not implemented

The architecture keeps gallery authorization in Next.js and biometric processing in the separate AI service.

```mermaid
flowchart TD
    A[Guest Browser] --> B[Existing Private Gallery]
    B --> C[Verify Guest Identity]
    C --> D[Face Search Consent]
    D --> E[Next.js Server]
    E --> F[Authenticated AI Service]
    F --> G[Validate Signed Assertion and Scope]
    G --> H[Restricted AI Database]
    H --> I[Gallery-Scoped Vector Search]
    I --> F
    F --> E
    E --> J[Existing Gallery Media Authorization]
    J --> A
```

### Component responsibilities

**Guest browser**

- Displays the optional face-search interface.
- Collects the selfie only after the guest chooses face search.
- Does not access the AI database.
- Does not call the AI service directly.
- Cannot determine or override consent status.

**Next.js server**

- Validates the existing gallery token and visitor grant.
- Establishes verified guest identity.
- Checks current consent, identity, subject authorization, and deletion state before issuing an assertion.
- Records consent and withdrawal.
- Creates authenticated AI-service requests.
- Revalidates gallery and visitor access before serving results.

**AI service**

- Verifies the trusted server request.
- Validates assertion signature, audience, expiry, replay state, operation, and gallery-scoped claims; it does not query Prisma.
- Processes selfie data in memory.
- Performs gallery-scoped vector search.
- Returns authorized media identifiers and limited match metadata.
- Does not expose embeddings to the browser.

**AI PostgreSQL database**

- Stores approved face-search embeddings.
- Stores gallery-scoped indexing metadata.
- Supports vector similarity search.
- Enforces restricted runtime access.

---

## 4. Guest identity verification — APPROVED DESIGN

A gallery-entry form submission is not sufficient identity verification.

Use email OTP or a signed verification link. Email verification is sufficient, subject to security controls.

Approved flow:

1. Guest enters the gallery through the existing access flow.
2. Guest chooses to enable optional face search.
3. Server sends a one-time verification challenge to the submitted email address.
4. Guest completes verification.
5. Server issues a short-lived, signed verification grant bound to:
   - Gallery ID.
   - Visitor ID.
   - Verified email identity.
   - Verification time.
   - Expiration.
6. Only then can the guest grant face-search consent.

The verification grant must be server-generated and must not be constructible by the browser.

### Identity requirements

- Never trust an email address simply because it was submitted.
- Never trust a visitor ID supplied by the browser.
- Never treat an existing visitor cookie as proof of email ownership.
- Verification challenges must expire and be single-use.
- Rate-limit verification attempts and code delivery.
- Do not reveal whether an email already belongs to a visitor.
- Bind the verified identity to the gallery and visitor context.
- Revoke or invalidate the verification grant when its security conditions are no longer satisfied.

### Required behavior and unresolved parameters

- Gallery entry, a submitted email address, a visitor ID, and a gallery cookie alone do not establish verified identity.
- Bind verification evidence to both the gallery and visitor. The browser cannot create or alter this evidence.
- Challenges are single-use and expire. Use rate limiting and responses that do not reveal whether an email is already associated with a visitor.
- A successful verification grant is scoped to the verified identity, gallery, and visitor. Recheck that scope before consent and face-search operations.
- **DECISION REQUIRED:** OTP/challenge lifetime, maximum attempts, resend throttling, verification evidence retention, challenge storage format, grant revocation conditions, and channel delivery/abuse controls.

---

## 5. Consent architecture

Face-search consent is a separate, optional permission.

It must not be inferred from:

- Gallery-entry consent.
- Gallery visitor creation.
- Gallery cookie issuance.
- Selfie upload alone.
- Photographer ownership of an uploaded photograph.

### 5.1 Logical Prisma model: `GalleryFaceSearchConsent` — APPROVED DESIGN

| Field            | Purpose                                                            |
| ---------------- | ------------------------------------------------------------------ |
| `id`             | Unique consent identifier                                          |
| `galleryId`      | Gallery scope                                                      |
| `visitorId`      | Associated gallery visitor                                         |
| `verificationId` | Reference to gallery- and visitor-bound verified identity evidence |
| `noticeVersion`  | Immutable notice version                                           |
| `purpose`        | Purpose identifier/version shown in the approved notice            |
| `dataCategories` | Data categories shown in the approved notice                       |
| `status`         | `GRANTED`, `WITHDRAWN`, `EXPIRED`, or `REVOKED` lifecycle state    |
| `grantedAt`      | Explicit grant timestamp                                           |
| `withdrawnAt`    | Withdrawal timestamp                                               |
| `createdAt`      | Record creation                                                    |
| `updatedAt`      | Record update                                                      |

Logical relationships and integrity rules:

- Required relations to `Gallery`, `GalleryVisitor`, and the verified identity record; all three must agree on `galleryId` and the visitor relation.
- `verificationId` must identify evidence for that same visitor and gallery.
- Store the immutable notice version, purpose, and data-category snapshot/version needed to prove what was accepted. Do not copy unnecessary personal data into the consent row.
- Index active consent lookup by gallery, visitor, and status; index verification reference and grant/withdrawal times for lifecycle operations.
- Enforce at most one currently granted consent for a gallery/visitor/purpose scope. The physical partial-unique-index strategy must be validated against the selected Prisma/database versions before migration.
- Gallery/visitor deletion behavior must not erase required consent evidence without an approved retention rule. Consent history is append-only; current state changes do not rewrite past event records.

### 5.2 Logical Prisma model: `GalleryFaceSearchConsentEvent` — APPROVED DESIGN

`GalleryFaceSearchConsentEvent` is append-only and records each consent lifecycle action.

Each event should record:

- Consent ID.
- Gallery ID.
- Visitor ID.
- Event type.
- Notice version.
- Timestamp.
- Actor type.
- Verification reference.
- Relevant reason or administrative action.

Possible event types:

- `GRANTED`
- `WITHDRAWN`
- `EXPIRED`
- `REVOKED`
- `DELETION_REQUESTED`
- `DELETION_COMPLETED`
- `DELETION_FAILED`

Events must not contain selfie data, face crops, embeddings, or unnecessary personal information.

Historical consent events must not be silently overwritten when consent changes. Enforce append-only behavior in the application role and migration permissions; index by consent and occurrence time, and by gallery and occurrence time. Exact evidence retention and any legal hold behavior remain unresolved.

### 5.3 Consent user experience — APPROVED DESIGN

The face-search choice must be unchecked by default.

The notice must clearly explain:

- Why face search is offered.
- What information is processed.
- How selfie processing works.
- That derived face embeddings may be stored.
- Which photographs may be searched.
- How long information is retained.
- How to withdraw consent.
- What happens after withdrawal.
- That ordinary gallery access remains available without face search.

A consent notice version must be immutable after publication. **DECISION REQUIRED:** final notice text, publication/versioning mechanism, approval owner, and exact audit evidence retention period.

---

## 6. Authorization of people appearing in photographs

This is a separate requirement from guest selfie consent.

A guest agreeing to submit a selfie does not authorize the system to index every other person appearing in gallery photographs.

Likewise, the photographer's possession of a photograph does not automatically establish permission for biometric indexing.

### Approved subject-authorization design

Only faces belonging to subjects with the required documented authorization may be indexed.

A subject authorization must be associated with:

- Gallery.
- Subject identity.
- Authorization evidence.
- Approved purpose.
- Notice or policy version.
- Authorization status.
- Grant and withdrawal timestamps.

For minors, an appropriate verified guardian authorization process must be defined before processing.

### Indexing rule

**Unknown or unauthorized faces must never enter the searchable vector index.**

If a photograph contains multiple people, the system must only index individually authorized subjects. It must not assume that authorization for one subject applies to everyone in the image.

If the system cannot reliably associate a detected face with an authorized subject, that face must be excluded.

### Unresolved subject-authorization operations

**DECISION REQUIRED:** how subject identity is established; acceptable authorization evidence; responsible verifier; guardian-authority verification; and operational withdrawal handling. Until these controls are specified and separately authorized for implementation, subject records are conceptual and indexing is not authorized. Use synthetic fixtures only.

---

## 7. Database architecture — APPROVED LOGICAL DESIGN

Database ownership is deliberately split. The main Prisma database is the authority for gallery access, verification, consent, subject authorization, and deletion workflow. The separate PostgreSQL `ai_private` schema stores embeddings and the minimum AI-service request-replay state needed for signed-request replay protection. The AI runtime cannot read or write Prisma-owned tables. These are logical designs; no structures or migrations have been created.

### 7.1 Main Prisma models

Additive logical models and key fields follow. Exact naming can be mapped to repository naming conventions during implementation without changing the approved ownership and lifecycle rules.

Prisma type convention for this logical design: identifiers and references are `String` values consistent with the existing CUID-based application records; timestamps are `DateTime`; retry/attempt counters are `Int`; immutable notice/data-category snapshots and minimal event metadata use `Json` only where structured values are necessary. Optionality follows the lifecycle described below. Exact enum/database representations and delete actions must be confirmed against the target Prisma/database versions and the retention requirements before DDL is generated.

| Model                                    | Logical fields and relationships                                                                                                                                                                                                                                                                                                                                                                                                 | Constraints and indexes                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GalleryFaceSearchVerification`          | `id`; `galleryId`; `visitorId`; verified channel (`EMAIL`); verified identity reference (email identity should be minimized and protected); verification time; status/revocation time; created/updated times. Required relations to Gallery and GalleryVisitor.                                                                                                                                                                  | Gallery/visitor pair must match the visitor's gallery. Index `(galleryId, visitorId, status)` and `(verifiedAt)`. Never infer identity from the visitor row or cookie. Retention and identity-data representation remain subject to the listed open parameters.                                                                                                                                                                                                                           |
| `GalleryFaceSearchVerificationChallenge` | `id`; `galleryId`; `visitorId`; challenge verifier (never the raw OTP/token); channel and destination reference; creation/expiry; attempt state; consumed/revoked state; relation to verification record when completed.                                                                                                                                                                                                         | Single use; expiry enforced server-side; gallery/visitor scope enforced; unique challenge verifier; indexes for `(galleryId, visitorId, status)`, expiry cleanup, and destination abuse controls. OTP expiry, attempt ceiling, resend throttling, hashing scheme, and retention are unresolved.                                                                                                                                                                                           |
| `GalleryFaceSearchConsent`               | `id`; `galleryId`; `visitorId`; `verificationId`; immutable `noticeVersion`; `purpose`; `dataCategories`; status; `grantedAt`; `withdrawnAt`; created/updated times. Relations to Gallery, GalleryVisitor, verification.                                                                                                                                                                                                         | Composite ownership consistency across gallery and visitor. At most one active grant per gallery/visitor/purpose. Index active lookup `(galleryId, visitorId, status)` and lifecycle timestamps. Implementing active uniqueness may require a database partial unique index outside the Prisma schema DSL; exact provider/version support is a prerequisite.                                                                                                                              |
| `GalleryFaceSearchConsentEvent`          | `id`; `consentId`; `galleryId`; `visitorId`; event type; notice version; occurred time; actor type; verification reference; minimal reason/admin action. Relations to consent and scope owners.                                                                                                                                                                                                                                  | Append-only application behavior; no selfie, crop, embedding, or unnecessary personal data. Index `(consentId, occurredAt)` and `(galleryId, occurredAt)`. Retention period is unresolved.                                                                                                                                                                                                                                                                                                |
| `FaceSubjectAuthorization`               | `id`; `galleryId`; pseudonymous subject reference; optional `visitorId` only when a separately verified process establishes the subject/visitor relationship; authorization status; purpose/policy version; evidence reference; authorizer type (`SUBJECT` or `GUARDIAN`); verified guardian reference where applicable; authorization/withdrawal times; created/updated times. Relation to Gallery and optional GalleryVisitor. | Unique subject reference within gallery; lookup `(galleryId, status)` and `(galleryId, visitorId)` plus evidence reference. No subject may be indexed unless this record is active and the face-to-subject association has been authorized. Identity establishment, evidence format, verifier, guardian checks, and withdrawal operations remain unresolved. Do not infer the visitor relationship from a face match or gallery-entry details; do not store face templates in this model. |
| `FaceSearchDeletionRequest`              | `id`; `galleryId`; target scope (`VISITOR`, `SUBJECT`, `MEDIA`, `GALLERY`); nullable scoped references `visitorId`, `subjectAuthorizationId`, and `mediaId`; idempotency key; lifecycle status; requested/completed times; attempt count; last safe error classification; next-attempt time. Relation to Gallery and the applicable target model.                                                                                | Unique idempotency key; composite gallery-scoped foreign keys for target references; a check constraint requires exactly the reference selected by `targetType` (all are null for gallery-wide deletion); indexes `(status, nextAttemptAt)`, `(galleryId, visitorId)`, `(galleryId, subjectAuthorizationId)`, and `(galleryId, mediaId)`. Must not contain biometric payloads. Attempt schedule, alert thresholds, and evidence retention are unresolved.                                 |

For safe composite ownership, use composite unique keys on referenced `(galleryId, id)` pairs where Prisma relations require them, then composite foreign keys from gallery-scoped children. Existing GalleryVisitor and GalleryMedia remain authoritative and retain their current semantics. `GalleryVisitor.consent` remains gallery-entry consent only. Deletion behavior must preserve the approved consent/audit evidence retention; cascade rules cannot be finalized until those retention periods and legal holds are specified.

### 7.2 Logical ERD

```mermaid
erDiagram
    Gallery ||--o{ GalleryVisitor : records
    Gallery ||--o{ GalleryFaceSearchVerification : scopes
    GalleryVisitor ||--o{ GalleryFaceSearchVerification : verifies
    GalleryFaceSearchVerification ||--o{ GalleryFaceSearchVerificationChallenge : proves
    Gallery ||--o{ GalleryFaceSearchConsent : scopes
    GalleryVisitor ||--o{ GalleryFaceSearchConsent : grants
    GalleryFaceSearchVerification ||--o{ GalleryFaceSearchConsent : supports
    GalleryFaceSearchConsent ||--o{ GalleryFaceSearchConsentEvent : records
    Gallery ||--o{ FaceSubjectAuthorization : scopes
    Gallery ||--o{ FaceSearchDeletionRequest : tracks
```

### 7.3 AI PostgreSQL `ai_private` logical schema

`pgvector` is approved; vector dimension is exactly 128. Schema objects are explicitly qualified. The AI runtime has access only to the approved AI objects and must never access Prisma tables or other application schemas.

| Table                        | Logical columns                                                                                                                                                                                                                                                                                                                          | Constraints and indexes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ai_private.face_embeddings` | `embedding_id TEXT` primary key; required `gallery_id TEXT`, `media_id TEXT`, `subject_authorization_id TEXT`, `model_id TEXT`, `model_version TEXT`; required `embedding vector(128)`; `created_at TIMESTAMPTZ`. Gallery/media/authorization IDs are opaque references supplied by the trusted server, not cross-database foreign keys. | All scope/model references required; vector type enforces 128 dimensions; unique `(gallery_id, media_id, subject_authorization_id, model_id, model_version)` prevents duplicate index records. B-tree indexes `(gallery_id, model_id, model_version)`, `(gallery_id, subject_authorization_id, model_id, model_version)`, and `(gallery_id, media_id)` support scoped search/deletion. Search filters by gallery, active searcher consent asserted by Next.js, active subject authorization, eligible media, and approved model. Query consent authorizes the guest search and is not conflated with a photographed subject's indexing authorization. |
| `ai_private.request_replays` | Required `jti TEXT` primary key; required `expires_at TIMESTAMPTZ`; `consumed_at TIMESTAMPTZ`. Request-security metadata only; no biometric data.                                                                                                                                                                                        | Unique `jti` provides atomic single-use enforcement; index `expires_at` for bounded cleanup. Replay claim must be committed before protected work so concurrent reuse is rejected. A retry uses a newly signed assertion and `jti`; deletion side effects additionally use the stable deletion idempotency key. Retention follows assertion expiry plus cleanup allowance, both unresolved.                                                                                                                                                                                                                                                           |

The extension is provisioned separately by an authorized administrator; migrations must not issue `CREATE EXTENSION` or elevate privileges. The standalone AI migration runner owns its migration ledger. Use a B-tree scope index for filtering. **Vector ANN index type, operator class, build parameters, and whether an ANN index is warranted remain unresolved** until target versions and representative synthetic-data benchmarks are known. Do not claim gallery isolation from a vector index alone; gallery filtering belongs in each parameterized SQL query. No foreign key from `ai_private` into Prisma is assumed or allowed.

### 7.4 Environment-dependent checks and unresolved parameters

Before implementation, record and verify rather than assume:

- Actual target PostgreSQL version for each database, Prisma support, transaction/DDL behavior, and compatible `pgvector` release.
- Whether the AI database permits `pgvector`, who installs it, its schema placement, and which role owns the extension.
- Migration, runtime, and administrator roles; schema/table grants; ability to enforce append-only events; no AI runtime access to Prisma tables, including `SELECT`.
- Prisma support for required composite relations, partial uniqueness, generated SQL and rollback/recovery in the deployed database.
- AI migration-runner transaction and advisory/locking behavior; existing migration ledger and clean-up policy.
- Vector distance metric/operator and ANN index strategy, gallery-scoped performance under synthetic volume, and query plans.
- Encryption at rest/in transit, backup/replica behavior, restore procedures, access logging, and deletion propagation.

No PostgreSQL or extension version, retention duration, index parameters, verification limit, or performance target is assigned here.

### 7.5 Migration ownership, ordering, prerequisites, and recovery

**Ownership:** Prisma migrations own only the main application database models in §7.1. Numbered standalone SQL migrations under `ai-service/migrations/` own only explicitly qualified objects in `ai_private`, including the embedding and replay-protection tables. The AI migration runner maintains `ai_private.schema_migrations`, checks migration checksums, serializes runs with a PostgreSQL advisory lock, and runs each migration and ledger insertion in its own transaction. It does not run automatically at FastAPI startup. Never use Prisma migrations for `ai_private`, and never let the AI service modify Prisma tables.

**Prerequisites before any implementation/migration authorization:**

1. Confirm exact PostgreSQL targets and compatibility for Prisma, migration behavior, and the selected `pgvector` release. These versions are environment-dependent and remain unset.
2. Have an authorized administrator provision/enable pgvector separately. Confirm extension schema, owner, availability, and extension version; neither migration runner nor runtime silently installs it.
3. Define separate least-privilege application, AI migration, and AI runtime roles. Verify the runtime cannot access any non-`ai_private` application object, including `SELECT`; verify it cannot create schemas/roles/databases or install extensions. The existing isolation checker must be reviewed and corrected to check outside-schema `SELECT` before it can serve as this gate.
4. Confirm Prisma/database support for gallery-scoped composite foreign keys, active-consent uniqueness, append-only event enforcement, and any required partial indexes. Record generated DDL and rollback behavior for the actual target.
5. Confirm extension/operator/index support and benchmark gallery-scoped queries with synthetic data before selecting a vector ANN index. There is no approved index type or parameter set yet.
6. Back up both databases, verify restore procedures, define maintenance/feature-disable controls, and agree on deletion/backup reconciliation before any persisted biometric record can exist. Production feature flag remains `false`.

**Ordering:**

1. Verify backups, database/extension capabilities, role grants, migration checksums, and disabled face-search state.
2. Apply the additive main Prisma migration first for verification, consent/events, subject authorization, and durable deletion orchestration. Validate foreign-key scope and uniqueness constraints. No runtime code is authorized by this design task.
3. Have the administrator provision the extension and schema/roles as approved; run the standalone AI SQL migration runner as its dedicated migration role to create the checksum ledger and then the qualified tables/indexes in increasing numeric version order.
4. Validate migration ledger/checksums and inspect both databases' grants. Test synthetic writes, gallery isolation, 128-dimensional vector constraints, replay rejection, deletion idempotency, and recovery procedures in an isolated environment.
5. Keep search disabled. Schema success does not authorize APIs, real-photo indexing, or production activation.

The exact point of extension provisioning relative to database creation is infrastructure-dependent; provisioning must precede any AI migration that uses the vector type/operator. The migration sequence must be recorded for the concrete environment before execution.

**Rollback and recovery:** Each standalone AI migration is transactional, but applied migration files are immutable and checksum-verified. Correct an applied migration only with a new, increasing forward migration. Prisma's migration history is also retained; do not assume generated Prisma migrations have safe automatic down migrations. Before any data exists, an owner-reviewed rollback may remove only newly added, unused structures after confirming no dependent release or migration ledger state. Once verification, consent, authorization, or biometric rows exist, prefer a corrective forward migration; never drop data or rewrite append-only events to simulate rollback. Keep the feature disabled, restore from verified backups only under the approved recovery procedure, then replay pending deletions and reconcile both databases before re-enabling any authorized operation. Backup/replica expiry and deletion-completion policy remain unresolved blockers.

---

## 8. Selfie and embedding lifecycle

### Approved selfie handling

Selfies should be processed in memory only.

- Accept only explicitly supported image formats.
- Enforce file-size and dimension limits.
- Validate actual image content, not only MIME headers.
- Reject malformed or ambiguous images.
- Process the image without persistent storage.
- Discard the input after processing.
- Never store raw selfies in PostgreSQL, R2, temporary permanent storage, or application logs.
- Do not return embeddings to the browser.

Temporary memory buffers must be released as soon as processing finishes or fails.

### Embedding storage

Embeddings are sensitive biometric-derived data.

They must:

- Be stored only in the restricted AI database.
- Be scoped to one gallery.
- Be associated with an authorized subject and eligible media.
- Carry a model identifier and version.
- Be protected by database access controls and encryption.
- Never appear in application logs, analytics, or browser responses.

### Approved retention principles and unresolved periods

| Data                              | Approved behavior                                                                                               | Unresolved parameter                                                   |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Submitted selfie                  | Memory-only; never persist; discard after request.                                                              | Supported formats, input limits, and secure buffer behavior.           |
| Temporary image buffers           | Memory-only until processing succeeds or fails.                                                                 | Runtime-specific buffer release behavior.                              |
| Face embeddings                   | Retain only until the corresponding photographed-subject authorization is withdrawn or the approved gallery retention deadline applies. Searcher-consent withdrawal alone does not delete persistent subject embeddings. | Exact gallery deadline and backup/replica expiry schedule. |
| Consent and verification evidence | Retain only the minimum evidence needed for the approved purpose.                                               | Exact periods, legal holds, and verification evidence retention.       |
| Consent events                    | Append-only, data-minimized history.                                                                            | Exact audit retention period and immutable notice publication process. |
| Deletion records                  | Minimal evidence for idempotency, recovery, and audit.                                                          | Exact retention and completion evidence.                               |

Backup expiry, replica expiry, disaster-recovery restoration behavior, and consent/audit evidence retention periods remain unresolved. No duration is implied. No indefinite biometric retention is allowed by this design.

---

## 9. Consent withdrawal and deletion

Withdrawal must stop the affected face-search permission immediately. Searcher consent and photographed-subject authorization are separate controls with separate deletion scopes.

Deletion must be reliable across the main Prisma database and the separate AI database.

These databases cannot participate in one ordinary atomic transaction. The main Prisma database therefore owns durable deletion orchestration. The AI service performs idempotent gallery-scoped deletion in `ai_private` and returns an outcome; no distributed transaction is assumed.

### Approved withdrawal behavior — owner decision recorded 2026-11-30

The owner-approved interpretation below **supersedes the earlier ambiguous phrase “consent withdrawal” as a general embedding-deletion trigger**. Searcher consent withdrawal is not photographed-subject authorization withdrawal.

#### Searcher face-search consent withdrawal

- Immediately revoke that visitor's permission to initiate further face searches.
- Next.js must stop issuing new AI search assertions for that visitor.
- Discard transient selfie and query-derived data, including any in-flight query buffers when safely possible.
- Do not automatically delete persistent gallery-photo embeddings belonging to photographed subjects.
- Searcher consent withdrawal does not imply photographed-subject authorization withdrawal.
- Ordinary private-gallery access remains available.

#### Photographed-subject authorization withdrawal

- Immediately block further indexing and searching under that authorization.
- Delete embeddings matching the exact `gallery_id` and `subject_authorization_id`.
- Preserve embeddings belonging to unrelated authorized subjects, including subjects appearing in the same photographs.

#### Gallery retention deadline

- Stop all face-search operations for the gallery.
- Delete all embeddings scoped to that gallery.
- Reconcile deletion across required replicas, backups, and restores according to the separately approved retention policy. The deadline and backup/replica schedule remain unresolved.

#### Identity relationship

- Never infer that a searcher is a photographed subject.
- Do not infer relationships from email, visitor ID, gallery cookie, surname, or face similarity.
- If the same person is both searcher and photographed subject, their subject embeddings are deleted only when their corresponding subject authorization is withdrawn or the gallery retention deadline applies.

### Approved withdrawal sequence

```mermaid
sequenceDiagram
    participant G as Guest
    participant N as Next.js
    participant P as Prisma DB
    participant A as AI Service
    participant V as AI Vector DB

    G->>N: Withdraw face-search consent
    N->>P: Mark consent withdrawn
    P-->>N: Persist withdrawal and block future search assertions
    N->>N: Discard transient selfie/query data
    N-->>G: Confirm withdrawal; gallery access remains available
```

Subject-authorization withdrawal and gallery retention expiry use separate deletion workflows. Subject withdrawal deletes only rows scoped to the exact gallery and authorization; gallery expiry deletes all rows scoped to the gallery. Both use durable, retryable, idempotent orchestration across the main Prisma and AI databases. A pending or failed deletion blocks the affected search/indexing scope.

### Approved searcher-withdrawal behavior

1. Record withdrawal in the main database.
2. Immediately deny new face-search requests and stop issuing AI search assertions for that visitor.
3. Discard transient selfie and query-derived data.
4. Keep ordinary private-gallery access available.
5. Do not automatically delete persistent gallery-photo embeddings; searcher withdrawal does not withdraw any subject's authorization.

### Approved subject/gallery deletion behavior

1. For subject-authorization withdrawal, block indexing and searching under that authorization before deletion begins.
2. Persist a durable, idempotent deletion request scoped to exact `gallery_id` and `subject_authorization_id`; delete only those embeddings.
3. For gallery retention expiry, stop all face-search operations and delete all embeddings scoped to that `gallery_id`.
4. Reconcile required replicas, backups, and restored copies under the separately approved retention policy.
5. Retry safely; record completion or failure. Pending or failed work continues to block the affected scope and never restores authorization.

### Deletion targets

The deletion workflow must support:

- One visitor's face-search permission and transient query data (this does not automatically delete photographed-subject embeddings).
- One subject's embeddings.
- One photograph's embeddings.
- One gallery's face-search data.
- All embeddings associated with the exact withdrawn subject authorization.

Gallery and media deletion must invalidate corresponding AI records.

### Idempotency

Repeated deletion requests must produce the same safe outcome.

A retry must not recreate embeddings or restore consent.

### Backup and recovery

Live-row deletion does not erase backups, replicas, exports, or snapshots. After restore, replay outstanding deletion requests/tombstones and reconcile affected scopes before face-search operations can resume. Keep affected searches disabled until reconciliation succeeds. Define backup/replica expiry, restore-point policy, deletion verification, and when deletion may be reported complete before implementation. Do not report backup erasure based only on deletion from the live database.

**DECISION REQUIRED:** retry schedule, alert thresholds, operator/dead-letter handling, backup deletion/expiry verification, and deletion completion evidence. No values are assigned here.

---

## 10. AI service authentication and API design

The AI service must only accept trusted server-to-server requests.

The browser must never directly access AI service endpoints.

### Approved authentication design

Next.js creates a short-lived signed assertion for each operation.

The assertion should include:

- Issuer.
- Audience.
- Gallery ID.
- Visitor ID.
- Consent ID.
- Verified identity reference.
- Operation.
- Issue time.
- Expiration.
- Unique request ID (`jti`).

The AI service validates:

- Signature.
- Issuer and audience.
- Expiration.
- Request uniqueness.
- Allowed operation.
- Gallery and visitor relationship.
- Gallery/visitor/consent/verified-identity scope and allowed operation in the assertion.
- Subject authorization and media eligibility claims issued by the trusted Next.js authorization gateway.

The AI service does not connect to Prisma. Before issuing an assertion, Next.js reads current consent, verification, subject authorization, and deletion state; after withdrawal it must immediately refuse new search assertions. The AI service validates signed claims and scope but must not claim to query live Prisma consent state. Assertion expiry limits stale authorization; its duration is unresolved.

Replay protection uses an atomic unique `jti` check in the shared `ai_private.request_replays` store before an operation executes. Concurrent duplicate assertions must not execute twice. Replay records expire after assertion expiry plus a cleanup allowance; both assertion lifetime and cleanup allowance remain unresolved.

The signing key must be stored securely and rotated through an approved process. **DECISION REQUIRED:** signing algorithm and key identifier/rotation protocol, key storage/access controls, rotation overlap and revocation, assertion lifetime/clock-skew allowance, replay-store expiry, and service-to-service rate limits.

An authenticated private network may be used as an additional control, not as a replacement for authorization checks.

### Proposed API operations

These are logical operations, not approved public route contracts.

| Operation            | Purpose                                                    |
| -------------------- | ---------------------------------------------------------- |
| Process selfie       | Validate and create a temporary query embedding            |
| Search gallery       | Search authorized embeddings in one gallery                |
| Index eligible media | Index only explicitly authorized subjects                  |
| Delete subject data  | Remove embeddings for one authorized subject               |
| Delete media data    | Remove embeddings associated with one media item           |
| Delete gallery data  | Remove all face-search records in a gallery                |
| Check readiness      | Report whether the service and required database are ready |

Final endpoint paths, methods, request formats, response formats, and error contracts must be approved before API implementation.

### Search response

The AI service should return only the minimum information needed by Next.js:

- Media IDs.
- Limited match metadata.
- Model/version information where operationally necessary.
- Request correlation ID.

It must not return:

- Raw embeddings.
- Selfie images.
- Face crops.
- Internal storage keys.
- Other galleries' records.
- Unnecessary personal information.

Next.js must revalidate gallery and visitor authorization before serving each result through the existing private media route.

---

## 11. Database roles and security

The AI service runtime role must remain restricted.

Approved privilege boundaries:

| Role                    | Responsibility                                  |
| ----------------------- | ----------------------------------------------- |
| Database administrator  | Provision PostgreSQL and pgvector               |
| Migration role          | Apply approved `ai_private` SQL migrations      |
| AI runtime role         | Read/write only the approved AI schema objects  |
| Prisma application role | Manage Prisma-owned gallery and consent records |

Security requirements:

- No superuser privilege for AI runtime.
- No database or role creation privilege.
- No extension installation privilege for AI runtime.
- No access to Prisma-managed tables from the AI runtime.
- No access to other application schemas.
- Parameterized SQL only.
- Gallery-scoped queries.
- Request authentication and replay protection.
- Rate limiting.
- Input validation.
- Secure error responses.
- No biometric information in logs.
- Secret rotation.
- No public database exposure.

Database role verification must run as part of migration and deployment validation.

---

## 12. Failure behavior

The system must fail closed for face search while preserving ordinary gallery access.

| Failure                       | Expected behavior                                   |
| ----------------------------- | --------------------------------------------------- |
| Identity not verified         | Do not allow biometric consent                      |
| Consent missing               | Reject face-search request                          |
| Consent withdrawn             | Reject search immediately                           |
| Subject authorization missing | Do not index or match that subject                  |
| Invalid gallery assertion     | Reject request                                      |
| Gallery mismatch              | Reject request without revealing other records      |
| AI database unavailable       | Disable face search; gallery remains accessible     |
| pgvector unavailable          | Do not start face-search functionality              |
| Deletion pending              | Block affected search operations                    |
| Deletion failure              | Keep search disabled for affected records and retry |
| Invalid selfie                | Reject safely without persistent storage            |
| Model unavailable             | Face search unavailable; gallery remains accessible |

`FACE_SEARCH_ENABLED=false` remains mandatory until all production approvals are complete.

---

## 13. Testing strategy

Any Phase 4 implementation tests must use synthetic data unless separate authorization explicitly permits another fixture class.

No customer photographs, guest selfies, real embeddings, or real biometric records may be used during this approval stage.

### Database tests

- Approved schema creation.
- pgvector availability.
- 128-dimensional vector validation.
- Index creation.
- Gallery-level isolation.
- Model-version isolation.
- Restricted runtime permissions.
- Migration rollback behavior where supported.
- Migration forward-only behavior.

### Identity and consent tests

- Unverified email cannot grant face-search consent.
- Existing visitor reuse cannot prove identity.
- Verification grant is gallery-bound.
- Verification grant expires.
- Verification challenge cannot be reused.
- Consent is unchecked by default.
- Consent is independent from gallery-entry consent.
- Withdrawal immediately blocks search.
- Old notice versions remain identifiable.

### Authorization tests

- Unauthorized subject cannot be indexed.
- Unknown face cannot be indexed.
- One subject's authorization cannot authorize another subject.
- Minor subject requires the approved guardian authorization flow.
- Media from another gallery cannot be returned.

### API and security tests

- Invalid signatures rejected.
- Wrong audience rejected.
- Expired assertions rejected.
- Replayed request IDs rejected.
- Browser-originated requests cannot invoke internal operations.
- Malformed images rejected.
- Oversized uploads rejected.
- Rate limits enforced.
- Sensitive data absent from logs and responses.

### Deletion tests

- Searcher consent withdrawal blocks new assertions and discards transient query data but does not delete persistent subject embeddings.
- Subject authorization withdrawal deletes only embeddings for the exact gallery and subject authorization.
- Unrelated authorized subjects, including subjects in the same photo, remain searchable after another subject's withdrawal.
- Gallery retention expiry stops search and deletes all embeddings scoped to that gallery.
- Media deletion invalidates corresponding embeddings.
- Gallery deletion removes all associated embeddings.
- Repeated deletion is idempotent.
- Failed deletion retries successfully.
- Pending deletion blocks search.
- Backup and recovery behavior follows the approved policy.

### Acceptance criteria

Phase 4 is not complete until:

- All approved migrations apply successfully.
- Runtime database permissions pass verification.
- Gallery isolation tests pass.
- Identity and consent tests pass.
- Subject authorization tests pass.
- Deletion and retry tests pass.
- Security tests pass.
- CI is green.
- Documentation matches implementation.
- No production biometric processing has been enabled without separate authorization.

---

## 14. Production readiness gates

Design approval does not satisfy these independent production-readiness gates.

| Gate                  | Required evidence                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------ |
| SFace provenance      | Verified training-data provenance                                                                            |
| Licensing             | Commercial and redistribution rights reviewed                                                                |
| Model authorization   | Explicit production approval                                                                                 |
| Accuracy              | Validation on explicitly authorized real photographs                                                         |
| False matches         | Measured false acceptance and false rejection rates                                                          |
| Subject authorization | Operational identity/evidence collection, verification, guardian checks, and withdrawal procedures completed |
| Identity              | Verification limits, evidence retention, abuse controls, and implementation tested                           |
| Privacy               | Final notice, retention periods, deletion/backup behavior, and applicable review completed                   |
| Deletion              | Verified deletion, retry, and backup behavior                                                                |
| Security              | Threat model and security testing approved                                                                   |
| Operations            | Monitoring, incident response, and deployment plan                                                           |

Passing synthetic tests does not establish real-world recognition accuracy.

The evaluation-only engine and its isolated API must not be repurposed as the production service or connected to production databases.

---

## 15. Approved design decision record

Approved in the project conversation on 2026-11-30. These decisions define the target design and do not authorize implementation.

| Area                  | Approved decision                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guest identity        | Email OTP or signed verification link; email verification is sufficient subject to security controls. Submitted email, gallery entry, visitor ID, and gallery cookie alone are not proof. Evidence is bound to gallery and visitor; challenges are single-use and expire.                                                                                                              |
| Photographed subjects | Only individually authorized subjects may be indexed. Guest selfie consent does not authorize other people. Unknown/unauthorized faces are excluded. Minors require verified guardian authorization.                                                                                                                                                                                   |
| Searcher consent      | Separate, explicit, optional, unchecked-by-default consent. Declining does not restrict ordinary gallery access. Link consent to verified identity, visitor, and gallery; preserve notice version, purpose, data categories, grant and withdrawal timestamps, and append-only events. Existing `GalleryVisitor.consent` remains gallery-entry consent only.                            |
| Retention             | Selfies are memory-only. Persistent subject embeddings end when the corresponding subject authorization is withdrawn or the approved gallery retention deadline applies. Searcher-consent withdrawal alone does not delete persistent subject embeddings. This interpretation supersedes the earlier ambiguous general “consent withdrawal” trigger. Biometric information is excluded from logs. |
| Withdrawal/deletion   | Searcher withdrawal immediately blocks that visitor's new searches and discards transient query data while preserving ordinary gallery access; it does not withdraw subject authorization. Subject withdrawal deletes only exact gallery/subject-authorization embeddings. Gallery deadline deletes all gallery-scoped embeddings. Durable, retryable, idempotent orchestration remains required; pending/failed deletion blocks the affected scope. |
| Database              | Main Prisma DB owns gallery, visitor, verification, consent, authorization, and deletion orchestration. Separate PostgreSQL `ai_private` owns biometric embeddings. pgvector is selected; dimension is 128. Prisma migrations own main DB; standalone SQL migrations own AI schema. An authorized administrator provisions pgvector. AI runtime uses a restricted role.                |
| AI authentication     | Authenticated server-to-server only; Next.js is authorization gateway. Short-lived signed assertions carry issuer, audience, gallery ID, visitor ID, consent ID, verified identity reference, operation, issue time, expiry, and unique `jti`. Validate signature, audience, expiration, authorization, and replay. Browser cannot access the AI database or call internal operations. |
| Production boundary   | `FACE_SEARCH_ENABLED=false`. No production biometric processing until independent production gates pass. Synthetic testing is permitted. Evaluation-only infrastructure is not repurposed as production service.                                                                                                                                                                       |

### Unresolved decisions and operational parameters

These remain explicit blockers; this document assigns no values:

- OTP/challenge expiry, maximum attempts, resend throttling, verification evidence retention, and challenge-storage protection.
- Subject identity establishment, acceptable evidence, verifier responsibility, guardian-authority verification, and operational withdrawal handling.
- Final consent notice, immutable notice publication/version process, audit evidence retention, and legal holds.
- Gallery embedding deadline; backup/replica expiry; disaster recovery; consent/audit retention periods; and deletion completion evidence.
- The owner-approved distinction between searcher-consent withdrawal and subject-authorization withdrawal is resolved. Visitor deletion semantics and any verified visitor-to-subject relationship remain unresolved; never infer that relationship. Do not infer biometric deletion from a visitor deletion unless a separately verified subject authorization is explicitly in scope.
- Deletion retry schedule, alert thresholds, operator handling, and backup deletion/expiry verification.
- Target PostgreSQL and pgvector versions, extension availability/ownership/schema, database roles/grants, and actual environment capability checks.
- Final vector operator and ANN index strategy/parameters, synthetic performance targets, and benchmarks.
- Signed assertion algorithm, key management/rotation/revocation, lifetime/clock-skew allowance, replay-store expiry, and rate limits.
- Exact API routes and request/response/error contracts remain outside this logical design and require a separately approved implementation contract.

---

## 16. Implementation sequencing after separate authorization

The following is a dependency sequence only. A separate owner instruction must authorize implementation before any model, migration, API, or biometric structure is created.

### Phase 4A — Database foundation

- Confirm PostgreSQL and pgvector availability.
- Resolve environment and operational blockers in §7.4–7.5 and this section.
- Translate the approved logical design into reviewed physical Prisma and AI SQL migrations.
- Approve generated DDL, privileges, indexes, migration ordering, and recovery steps for the actual environment.
- Apply migrations only after separate implementation authorization and successful prerequisites.
- Validate with synthetic data.

### Phase 4B — Identity and consent

- Implement verified identity flow.
- Implement separate consent lifecycle.
- Implement consent event history.
- Implement subject authorization records.
- Implement withdrawal and deletion orchestration.
- Test all failure states.

### Phase 4C — Secure service integration

- Implement authenticated Next.js-to-AI communication.
- Implement authorization checks.
- Implement gallery-scoped search contracts.
- Implement indexing eligibility checks.
- Implement deletion operations.
- Keep production face search disabled.

### Phase 4D — Validation

- Run synthetic integration tests.
- Verify database isolation.
- Verify consent and deletion behavior.
- Verify runtime permissions.
- Verify CI.
- Update ERD, API reference, migration documentation, and Phase 4 report.

---

## 17. Approval and authorization record

| Item                                                                                                                 | Status                                                       |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Logical identity, consent, subject-authorization, retention principles, and deletion behavior                        | DESIGN DECISIONS APPROVED — 2026-11-30                       |
| Logical Prisma ownership and AI PostgreSQL/pgvector design                                                           | DESIGN DECISIONS APPROVED — 2026-11-30                       |
| Signed server-to-server assertion design                                                                             | DESIGN DECISIONS APPROVED — 2026-11-30                       |
| Environment-specific versions, index strategy, and operational limits                                                | DECISION REQUIRED                                            |
| Final notice, subject-evidence operations, retention periods, deletion/backup operations, and signing-key parameters | DECISION REQUIRED                                            |
| Physical Prisma models, SQL migrations, database structures, and APIs                                                | NOT AUTHORIZED                                               |
| Real-photo indexing or biometric processing                                                                          | NOT AUTHORIZED                                               |
| Production face-search activation                                                                                    | NOT AUTHORIZED; `FACE_SEARCH_ENABLED=false` remains approved |

**Implementation rule:** Do not create Prisma models, SQL migrations, database structures, APIs, or process real biometric data until separate implementation authorization is given and environment prerequisites pass.

**Repository safety rule:** Continue work on `SFace-inte`. Keep PR #17 open and unmerged. Do not switch branches or modify the production feature flag as part of this design-only task.
