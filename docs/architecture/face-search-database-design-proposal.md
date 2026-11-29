# Phase 4 — Face Search Architecture & Database Design

**Status:** PROPOSED — NOT APPROVED FOR IMPLEMENTATION
**Project:** DDS Photographer Website  
**Implementation branch:** `SFace-inte`  
**Baseline commit:** `55541b1`  
**Pull request:** #17 — remains open and unmerged  
**Scope:** PostgreSQL + pgvector, identity verification, consent, retention, deletion, service security, and synthetic testing.

> **PROPOSED — NOT APPROVED FOR IMPLEMENTATION**
>
> This document proposes an architecture for review. It does not authorize migrations, face-search APIs, real-photo processing, or production activation.

> All decisions in this proposal remain pending unless separately approved in an owner decision record. Proposed defaults are not decisions.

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

| Area | Current behavior |
|---|---|
| Gallery | `Gallery` is the gallery ownership boundary. |
| Media | `GalleryMedia` belongs to one gallery. |
| Visitor | `GalleryVisitor` belongs to one gallery. |
| Visitor uniqueness | Unique constraint on `[galleryId, email]`. |
| Gallery entry | `submitGalleryEntry` validates visitor details and gallery-entry consent. |
| Visitor reuse | `upsertGalleryVisitor` reuses a record by gallery ID and normalized email. |
| Access | A signed, gallery-scoped visitor cookie grants access. |
| Main database | Managed through Prisma. |
| AI database | Separate PostgreSQL `ai_private` schema. |
| AI migrations | Standalone SQL migrations; never Prisma migrations. |
| AI runtime | Restricted database role with schema-level privilege checks. |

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

## 3. Proposed architecture

The architecture keeps gallery authorization in Next.js and biometric processing in the separate AI service.

```mermaid
flowchart TD
    A[Guest Browser] --> B[Existing Private Gallery]
    B --> C[Verify Guest Identity]
    C --> D[Face Search Consent]
    D --> E[Next.js Server]
    E --> F[Authenticated AI Service]
    F --> G[Consent and Authorization Check]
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
- Records consent and withdrawal.
- Creates authenticated AI-service requests.
- Revalidates gallery and visitor access before serving results.

**AI service**

- Verifies the trusted server request.
- Checks consent and gallery authorization.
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

## 4. Guest identity verification

### Proposed decision: verify identity before biometric consent

A gallery-entry form submission is not sufficient identity verification.

The recommended approach is an email one-time verification code or signed verification link.

Proposed flow:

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

### Open identity decision

Email verification is the proposed default. The project owner must approve whether email verification is sufficient or whether mobile verification is also required.

---

## 5. Consent architecture

Face-search consent is a separate, optional permission.

It must not be inferred from:

- Gallery-entry consent.
- Gallery visitor creation.
- Gallery cookie issuance.
- Selfie upload alone.
- Photographer ownership of an uploaded photograph.

### 5.1 Proposed consent record

Proposed main Prisma model: `GalleryFaceSearchConsent`.

| Field | Purpose |
|---|---|
| `id` | Unique consent identifier |
| `galleryId` | Gallery scope |
| `visitorId` | Associated gallery visitor |
| `verifiedIdentityId` | Reference to the verified identity evidence |
| `noticeVersion` | Immutable notice version |
| `purpose` | Explicit face-search purpose |
| `dataCategories` | Categories explained to the guest |
| `status` | Granted, withdrawn, expired, or revoked |
| `grantedAt` | Explicit grant timestamp |
| `withdrawnAt` | Withdrawal timestamp |
| `createdAt` | Record creation |
| `updatedAt` | Record update |

The exact Prisma field types, relationships, indexes, and deletion behavior require approval before implementation.

### 5.2 Consent events

Proposed append-only model: `GalleryFaceSearchConsentEvent`.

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

Historical consent events must not be silently overwritten when consent changes.

### 5.3 Consent user experience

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

A consent notice version must be immutable after publication.

---

## 6. Authorization of people appearing in photographs

This is a separate requirement from guest selfie consent.

A guest agreeing to submit a selfie does not authorize the system to index every other person appearing in gallery photographs.

Likewise, the photographer's possession of a photograph does not automatically establish permission for biometric indexing.

### Proposed authorization model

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

### Approval required

The project owner must decide how subject authorization will be collected and verified, and who is responsible for confirming that a photograph is eligible for biometric indexing.

Until that decision is approved, use synthetic fixtures only.

---

## 7. Database architecture

Two database ownership boundaries are proposed.

### 7.1 Main Prisma database

The main database owns:

- Gallery.
- Gallery media.
- Gallery visitor.
- Verified identity evidence.
- Face-search consent.
- Consent events.
- Subject authorization.
- Deletion requests and orchestration state.

The main database remains the source of truth for gallery access and consent.

### 7.2 AI PostgreSQL database

The separate `ai_private` schema owns:

- Face embedding records.
- Model and embedding version metadata.
- Gallery-scoped search indexes.
- Indexing state.
- Deletion processing state, where required for AI database operations.

The AI service must not modify Prisma-managed tables.

### 7.3 Proposed logical ERD

The following is conceptual. It is not an approved migration or final SQL schema.

```mermaid
erDiagram
    Gallery ||--o{ GalleryMedia : contains
    Gallery ||--o{ GalleryVisitor : records
    Gallery ||--o{ GalleryFaceSearchConsent : controls
    GalleryVisitor ||--o{ GalleryFaceSearchConsent : grants
    GalleryFaceSearchConsent ||--o{ GalleryFaceSearchConsentEvent : records
    Gallery ||--o{ FaceSubjectAuthorization : authorizes
    Gallery ||--o{ FaceSearchDeletionRequest : tracks

    GalleryFaceSearchConsent {
        string id PK
        string galleryId FK
        string visitorId FK
        string verifiedIdentityId
        string noticeVersion
        string purpose
        string status
        datetime grantedAt
        datetime withdrawnAt
    }

    GalleryFaceSearchConsentEvent {
        string id PK
        string consentId FK
        string eventType
        string noticeVersion
        datetime occurredAt
    }

    FaceSubjectAuthorization {
        string id PK
        string galleryId FK
        string subjectReference
        string status
        string evidenceReference
        datetime authorizedAt
        datetime withdrawnAt
    }

    FaceSearchDeletionRequest {
        string id PK
        string galleryId FK
        string targetType
        string targetId
        string status
        datetime requestedAt
        datetime completedAt
    }
```

### 7.4 Proposed AI database entity

Conceptual `ai_private.face_embeddings` record:

| Field | Purpose |
|---|---|
| `id` | Embedding record identifier |
| `gallery_id` | Mandatory gallery boundary |
| `media_id` | Reference to gallery media |
| `subject_id` | Authorized subject reference |
| `model_id` | Model identifier |
| `model_version` | Model version |
| `embedding` | 128-dimensional vector |
| `created_at` | Creation timestamp |

Recommended constraints:

- Mandatory gallery ID.
- Mandatory media ID.
- Mandatory subject ID.
- Mandatory model version.
- Vector dimension exactly 128 for the approved SFace model.
- Foreign-key-like integrity checks against the authoritative records where feasible.
- Appropriate uniqueness rules to prevent duplicate indexing.
- Gallery and model-aware indexes.
- No global search endpoint.

### 7.5 pgvector requirements

The proposed design uses PostgreSQL with pgvector.

Before migration approval:

1. Confirm the PostgreSQL server version.
2. Confirm whether pgvector is installed and available.
3. Confirm the extension's supported version.
4. Confirm who owns extension installation.
5. Confirm the migration runner's privileges.
6. Select the vector index strategy and similarity operator.
7. Benchmark gallery-scoped queries with representative synthetic data.

The migration runner must not silently install extensions or acquire elevated privileges.

The extension should be provisioned by an appropriately authorized database administrator or infrastructure process.

### 7.6 Gallery isolation

Every vector-search query must include the trusted gallery ID.

The gallery filter must be applied inside the database query, not after retrieving global results.

Search must also constrain:

- Authorized subject.
- Eligible media.
- Active authorization.
- Approved model version.
- Current consent and deletion state.

Cross-gallery results must be impossible even if a caller submits a valid media ID or visitor ID belonging to another gallery.

---

## 8. Selfie and embedding lifecycle

### Proposed selfie handling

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

### Retention proposal

The following is a proposed policy for approval:

| Data | Proposed retention |
|---|---|
| Submitted selfie | Memory-only; discard after request |
| Temporary image buffers | Until processing completes or fails |
| Face embeddings | Until consent withdrawal, authorization withdrawal, or the approved gallery retention deadline |
| Consent records | Retain the minimum evidence required by the approved legal and business retention policy |
| Consent event history | Retain according to the approved audit retention policy |
| Deletion operation records | Retain minimal completion evidence under the approved audit policy |

The exact gallery retention deadline and audit retention periods remain decisions for the project owner.

No indefinite biometric retention should be assumed.

---

## 9. Consent withdrawal and deletion

Withdrawal must stop face-search use immediately.

Deletion must be reliable across the main Prisma database and the separate AI database.

These databases cannot participate in one ordinary atomic transaction. The design therefore uses durable deletion orchestration.

### Proposed withdrawal sequence

```mermaid
sequenceDiagram
    participant G as Guest
    participant N as Next.js
    participant P as Prisma DB
    participant A as AI Service
    participant V as AI Vector DB

    G->>N: Withdraw face-search consent
    N->>P: Mark consent withdrawn
    P-->>N: Persist withdrawal and deletion request
    N->>A: Authenticated deletion request
    A->>V: Delete gallery-scoped embeddings
    V-->>A: Deletion result
    A-->>N: Completion status
    N->>P: Record deletion completion
    N-->>G: Confirm withdrawal
```

### Required behavior

1. Record withdrawal in the main database.
2. Immediately deny new face-search requests.
3. Persist a durable deletion request.
4. Delete associated embeddings in the AI database.
5. Retry failed deletion operations safely.
6. Record completion or failure.
7. Ensure pending deletion prevents search.
8. Never restore search permission merely because deletion failed.

### Deletion targets

The deletion workflow must support:

- One visitor's face-search data.
- One subject's embeddings.
- One photograph's embeddings.
- One gallery's face-search data.
- All face-search data associated with withdrawn authorization.

Gallery and media deletion must invalidate corresponding AI records.

### Idempotency

Repeated deletion requests must produce the same safe outcome.

A retry must not recreate embeddings or restore consent.

### Backup and recovery

The final design must define how deleted biometric data is handled in database backups, replicas, exports, and disaster recovery.

A successful application-level deletion must not be represented as complete if recoverable copies remain outside the approved retention policy.

---

## 10. AI service authentication and API design

The AI service must only accept trusted server-to-server requests.

The browser must never directly access AI service endpoints.

### Proposed authentication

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
- Current consent state.
- Subject and media authorization.

The signing key must be stored securely and rotated through an approved process.

An authenticated private network may be used as an additional control, not as a replacement for authorization checks.

### Proposed API operations

These are logical operations, not approved public route contracts.

| Operation | Purpose |
|---|---|
| Process selfie | Validate and create a temporary query embedding |
| Search gallery | Search authorized embeddings in one gallery |
| Index eligible media | Index only explicitly authorized subjects |
| Delete subject data | Remove embeddings for one authorized subject |
| Delete media data | Remove embeddings associated with one media item |
| Delete gallery data | Remove all face-search records in a gallery |
| Check readiness | Report whether the service and required database are ready |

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

Proposed privilege boundaries:

| Role | Responsibility |
|---|---|
| Database administrator | Provision PostgreSQL and pgvector |
| Migration role | Apply approved `ai_private` SQL migrations |
| AI runtime role | Read/write only the approved AI schema objects |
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

| Failure | Expected behavior |
|---|---|
| Identity not verified | Do not allow biometric consent |
| Consent missing | Reject face-search request |
| Consent withdrawn | Reject search immediately |
| Subject authorization missing | Do not index or match that subject |
| Invalid gallery assertion | Reject request |
| Gallery mismatch | Reject request without revealing other records |
| AI database unavailable | Disable face search; gallery remains accessible |
| pgvector unavailable | Do not start face-search functionality |
| Deletion pending | Block affected search operations |
| Deletion failure | Keep search disabled for affected records and retry |
| Invalid selfie | Reject safely without persistent storage |
| Model unavailable | Face search unavailable; gallery remains accessible |

`FACE_SEARCH_ENABLED=false` remains mandatory until all production approvals are complete.

---

## 13. Testing strategy

All initial Phase 4 tests must use synthetic data.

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

- Visitor withdrawal deletes associated embeddings.
- Subject authorization withdrawal deletes subject embeddings.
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

The following remain independent approval requirements.

| Gate | Required evidence |
|---|---|
| SFace provenance | Verified training-data provenance |
| Licensing | Commercial and redistribution rights reviewed |
| Model authorization | Explicit production approval |
| Accuracy | Validation on explicitly authorized real photographs |
| False matches | Measured false acceptance and false rejection rates |
| Subject authorization | Approved method for authorizing photographed people |
| Identity | Approved guest verification method |
| Privacy | Approved consent and retention policy |
| Deletion | Verified deletion, retry, and backup behavior |
| Security | Threat model and security testing approved |
| Operations | Monitoring, incident response, and deployment plan |

Passing synthetic tests does not establish real-world recognition accuracy.

The evaluation-only engine and its isolated API must not be repurposed as the production service or connected to production databases.

---

## 15. Approval decisions required

These decisions should be resolved before implementation.

| # | Decision | Proposed default |
|---|---|---|
| 1 | Guest identity verification | Email OTP or signed verification link |
| 2 | Is email verification sufficient? | Yes, subject to owner approval |
| 3 | Face-search consent | Separate, explicit, optional consent |
| 4 | Photographed-subject authorization | Index only individually authorized subjects |
| 5 | Minor authorization | Verified guardian authorization |
| 6 | Embedding database | Separate PostgreSQL `ai_private` schema with pgvector |
| 7 | Embedding dimensions | 128 |
| 8 | Selfie retention | Memory-only |
| 9 | Embedding retention | Until withdrawal, authorization withdrawal, or approved gallery deadline |
| 10 | Withdrawal behavior | Immediately block search, then durable deletion |
| 11 | Cross-database deletion | Durable, retryable orchestration |
| 12 | AI service access | Authenticated server-to-server only |
| 13 | Production feature flag | `FACE_SEARCH_ENABLED=false` |
| 14 | Migration ownership | Main DB via Prisma; AI DB via standalone SQL runner |

The proposed defaults are recommendations, not approved decisions.

---

## 16. Implementation plan after approval

Implementation should be split into controlled stages.

### Phase 4A — Database foundation

- Confirm PostgreSQL and pgvector availability.
- Approve the logical ERD and exact schema.
- Approve Prisma consent and audit models.
- Approve AI database tables and indexes.
- Approve migration ownership and privileges.
- Apply migrations only after approval.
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

## 17. Approval record

No approval should be inferred from this draft.

| Approval item | Status |
|---|---|
| Logical database architecture | Pending |
| pgvector schema and indexes | Pending |
| Guest identity verification | Pending |
| Face-search consent design | Pending |
| Photographed-subject authorization | Pending |
| Retention policy | Pending |
| Deletion and backup policy | Pending |
| API authentication design | Pending |
| Security and threat model | Pending |
| Implementation authorization | Pending |

**Final implementation rule:** No migrations, face-search API, or real biometric processing until the relevant design decisions are approved.

**Repository safety rule:** Continue work on `SFace-inte`. Keep PR #17 open and unmerged. Do not switch branches or modify the production feature flag as part of this design-only task.
