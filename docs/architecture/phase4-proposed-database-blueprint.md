# Phase 4 — Proposed Database Blueprint

**Status: PROPOSED EXAMPLES — NOT IMPLEMENTED — IMPLEMENTATION NOT AUTHORIZED**

These sketches translate the approved logical ownership design into reviewable candidates. They are not migration-ready DDL and do not resolve owner decisions. No Prisma schema, SQL migration, database object, extension or biometric record is created by this document. `FACE_SEARCH_ENABLED=false` remains required.

Authority: [approved logical design](face-search-database-design-proposal.md), [owner decisions](phase4-owner-decisions.md), [technical analysis](phase4-technical-decision-analysis.md). Existing schema remains the source of truth for current implementation.

## Ownership boundary

| Store                          | Proposed data                                                                                                                                                                                                                                                                   | Cross-store relationship                                                                                                                       |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Main Prisma database           | Identity-verification evidence, face-search consent/events, photographed-subject authorization/evidence, per-gallery media eligibility, durable indexing/deletion operations and audit metadata. Existing `Gallery`, `GalleryMedia`, and `GalleryVisitor` remain authoritative. | Owns authorization and operation lifecycle. Same-gallery references should use composite unique/FK constraints. No raw biometric data.         |
| PostgreSQL `ai_private` schema | Authorized persistent photo embeddings (128 dimensions), request replay claims and deletion/block markers needed for fail-closed behavior.                                                                                                                                      | No cross-database FK. Use opaque IDs and exact gallery scope in every key/query. Never store selfie/query embeddings.                          |
| Media storage                  | Existing private photo objects.                                                                                                                                                                                                                                                 | AI worker receives an authorized server-side media reference/stream; no public URL or browser credential. Exact delivery mechanism is pending. |

## Proposed main-database Prisma model sketches

The following are conceptual examples, not compile-ready Prisma definitions. Names, fields and relations must be reconciled with actual schema and owner choices before separately authorized implementation. In particular, identity evidence type, name-requiredness, event detail retention, relation deletion behavior and job backend remain unresolved.

```prisma
// Existing Gallery / GalleryVisitor / GalleryMedia are not reproduced here.
// Future revisions may require @@unique([galleryId, id]) on referenced parents
// so composite foreign keys can enforce same-gallery ownership.

model FaceSearchIdentityEvidence {
  id          String   @id @default(cuid())
  galleryId   String
  visitorId   String
  status      String   // proposed enum after identity model approval
  evidenceRef String?  // opaque reference; do not store challenge secret/OTP
  verifiedAt  DateTime?
  expiresAt   DateTime?
  revokedAt   DateTime?
  createdAt   DateTime @default(now())
  // Proposed composite FK: (galleryId, visitorId) -> GalleryVisitor.
  @@index([galleryId, visitorId, status])
  @@index([status, expiresAt])
}

model GalleryFaceSearchConsent {
  id               String   @id @default(cuid())
  galleryId        String
  visitorId        String
  identityEvidenceId String
  state            String   // proposed enum: granted / withdrawn / expired
  noticeVersion    String
  purpose          String
  dataCategories   Json
  grantedAt        DateTime?
  withdrawnAt      DateTime?
  createdAt        DateTime @default(now())
  // Proposed same-gallery composite FKs to visitor and identity evidence.
  events           GalleryFaceSearchConsentEvent[]
  @@index([galleryId, visitorId, state])
}

model GalleryFaceSearchConsentEvent {
  id          String   @id @default(cuid())
  galleryId   String
  consentId   String
  eventType   String   // proposed enum; append-only grant/withdrawal/expiry
  noticeVersion String?
  occurredAt  DateTime @default(now())
  actorRef    String?  // minimized pseudonymous actor reference
  consent     GalleryFaceSearchConsent @relation(fields: [consentId], references: [id], onDelete: Restrict)
  @@index([galleryId, consentId, occurredAt])
}

model FaceSubjectAuthorization {
  id              String   @id @default(cuid())
  galleryId       String
  subjectRef      String   // gallery-scoped opaque ref, not inferred visitor identity
  status          String   // proposed enum: pending / active / withdrawn / rejected
  evidenceRef     String?  // access-controlled evidence reference, never image/embedding
  verifiedByRef   String?
  authorizedAt    DateTime?
  withdrawnAt     DateTime?
  createdAt       DateTime @default(now())
  eligibility     FaceSubjectMediaEligibility[]
  @@unique([galleryId, subjectRef])
  @@index([galleryId, status])
}

model FaceSubjectMediaEligibility {
  id                     String   @id @default(cuid())
  galleryId              String
  mediaId                String
  subjectAuthorizationId String
  status                 String   // proposed enum; explicit reviewed face/media association
  reviewedByRef          String?
  evidenceRef            String?
  approvedAt             DateTime?
  withdrawnAt            DateTime?
  authorization          FaceSubjectAuthorization @relation(fields: [subjectAuthorizationId], references: [id], onDelete: Restrict)
  @@unique([galleryId, mediaId, subjectAuthorizationId])
  @@index([galleryId, mediaId, status])
  @@index([galleryId, subjectAuthorizationId, status])
}

model FaceIndexOperation {
  id             String   @id @default(cuid())
  galleryId      String
  mediaId        String
  subjectAuthorizationId String
  idempotencyKey String   @unique
  status         String   // proposed enum; queued / running / completed / failed / blocked
  attemptCount   Int      @default(0)
  nextAttemptAt  DateTime?
  safeErrorCode  String?
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt
  completedAt    DateTime?
  @@index([galleryId, status, createdAt])
}

model FaceDeletionOperation {
  id             String   @id @default(cuid())
  galleryId      String
  scope          String   // visitor / subject / media / gallery
  targetRef      String   // exact opaque scope reference; no contact or biometric data
  idempotencyKey String   @unique
  status         String   // pending / running / retrying / failed / completed
  attemptCount   Int      @default(0)
  nextAttemptAt  DateTime?
  safeErrorCode  String?
  requestedAt    DateTime @default(now())
  completedAt    DateTime?
  @@index([galleryId, status, nextAttemptAt])
}

model FaceSearchAuditEvent {
  id          String   @id @default(cuid())
  galleryId   String
  actorRef    String?
  eventType   String
  operationId String?
  occurredAt  DateTime @default(now())
  details     Json?    // strict allowlist; never image, selfie, vector, landmarks, PIN or token
  @@index([galleryId, occurredAt])
  @@index([eventType, occurredAt])
}
```

### Relational requirements

- Add same-gallery composite constraints for every child referencing `GalleryVisitor`, `GalleryMedia`, `GalleryFaceSearchConsent`, `FaceSearchIdentityEvidence`, or `FaceSubjectAuthorization`. Existing parent composite unique keys may need a separate reviewed schema change.
- `FaceSubjectMediaEligibility` is the explicit authorization-to-photo edge. A subject grant alone does not identify which detected face in a photo belongs to that subject. Pending, uncertain, missing or withdrawn edges are ineligible.
- The subject reference must never be inferred from visitor/email/mobile/PIN/cookie, surname, or face similarity. Visitor deletion must not delete subject embeddings unless a separately verified subject authorization is in exact scope.
- Consent and audit events are append-only by application policy; retention and legally required evidence are undecided. Do not put raw challenge material or face data in these records.
- Existing `GalleryVisitor.consent` remains gallery-entry consent only. It must not be reused as biometric consent.
- Job queue messages contain only opaque operation IDs. No selfie, photo bytes, embedding or evidence payload in the queue.
- Main DB owns durable outbox/job and deletion orchestration state. Cross-database completion requires reconciliation; no transaction spans the two stores.

## Proposed AI PostgreSQL SQL sketch

Prerequisite: an authorized administrator has installed a compatible pgvector release. The migration must not issue `CREATE EXTENSION`. All object names, types and constraints are illustrative; exact PostgreSQL/pgvector versions are unresolved.

```sql
-- Proposed standalone migration, executed by an approved migrator only.
-- ai_private schema and vector extension are provisioned separately.

CREATE TABLE ai_private.face_embeddings (
    embedding_id       uuid PRIMARY KEY,
    gallery_id         text NOT NULL,
    media_id           text NOT NULL,
    subject_authorization_id text NOT NULL,
    model_id           text NOT NULL,
    model_version      text NOT NULL,
    embedding          vector(128) NOT NULL,
    created_at         timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT face_embedding_scope_unique
      UNIQUE (gallery_id, media_id, subject_authorization_id, model_id, model_version)
);

CREATE INDEX face_embeddings_gallery_media_idx
  ON ai_private.face_embeddings (gallery_id, media_id);
CREATE INDEX face_embeddings_gallery_subject_idx
  ON ai_private.face_embeddings (gallery_id, subject_authorization_id);

-- Proposed replay ledger. `jti` must be claimed atomically before side effects.
CREATE TABLE ai_private.request_replays (
    jti             text PRIMARY KEY,
    operation       text NOT NULL,
    expires_at      timestamptz NOT NULL,
    claimed_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX request_replays_expiry_idx ON ai_private.request_replays (expires_at);

-- Fail-closed scope barrier while deletion/withdrawal is pending or reconciling.
CREATE TABLE ai_private.deletion_blocks (
    gallery_id      text NOT NULL,
    scope           text NOT NULL CHECK (scope IN ('visitor','subject','media','gallery')),
    target_ref      text NOT NULL,
    operation_id    text NOT NULL UNIQUE,
    state           text NOT NULL CHECK (state IN ('blocked','reconciling')),
    created_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (gallery_id, scope, target_ref)
);
```

The vector index is intentionally omitted until metric and benchmark approval. Conditional example only (not selected or authorized): `CREATE INDEX ... USING hnsw (embedding vector_cosine_ops);` Exact search with B-tree scope filters is the initial benchmark baseline. If ANN is later proposed, measure recall and latency after gallery/subject filters; do not assume an index preserves all matching results.

### Database constraints and privileges

- No AI-side FK can enforce references into the separate Prisma database. AI writes require a signed, operation-scoped assertion plus main-application eligibility checks; the AI service rechecks its own gallery and deletion scope.
- Every search, insert, and delete must predicate on `gallery_id` and exact scope. Subject withdrawal deletes only `(gallery_id, subject_authorization_id)` matches. Gallery expiry blocks and deletes all rows for that `gallery_id`. Searcher-consent withdrawal deletes query/transient data and revokes search assertions; it does not delete persistent subject rows.
- Runtime role: approved schema `USAGE`, required table DML only, no schema `CREATE`, ownership, outside-schema access, extension install, database/role creation, or elevated role. Migrator: `ai_private` `USAGE`/`CREATE` for approved migrations, but no general admin capability. Extension provisioning is administrator-owned.
- Validate effective grants, PUBLIC privileges, inherited roles, and roles reachable by `SET ROLE` with the existing isolation checker and isolated PostgreSQL regression suite. Do not weaken that checker.
- `request_replays` expiry and cleanup, deletion-block race protocol, concurrent search-vs-withdrawal semantics, and recovery from partial commits must be specified and tested before deployment.

## Migration ordering and recovery (proposed)

1. Verify target PostgreSQL/pgvector support, network/TLS, backups, provider extension state, and all migration prerequisites.
2. Administrator provisions extension and grants; capture evidence and exact versions.
3. Apply reviewed Prisma migration for application records and same-gallery constraints; preserve existing gallery behavior.
4. Apply reviewed AI SQL migration to the already-provisioned `ai_private` schema using migrator role.
5. Run privilege/isolation checks, synthetic cross-gallery tests, constraints, and rollback/restore rehearsal before connecting an API.
6. Only separately authorized later implementation can add worker/API paths. Feature remains disabled.

Rollback must be reviewed per migration: schema rollback may remove metadata but must never silently orphan embeddings or erase required deletion tombstones. If data exists, prefer a forward repair/disable-search state and a verified reconciliation plan over destructive down-migration. No live data exists by this proposal; no migration has been created.
