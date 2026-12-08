# Stage 1A — Development Face Runtime Architecture

**Status:** Proposed development-only architecture

**Scope:** Separate local development face processing from the existing synthetic evaluation runtime. This document does not authorize production face search, production embeddings, or processing of customer media.

## 1. Runtime boundary

The repository will contain two independent runtime policies:

| Runtime | Input policy | Database | Authorization | Production use |
| --- | --- | --- | --- | --- |
| Evaluation | Synthetic, explicitly authorized fixtures only | Disposable evaluation PostgreSQL/pgvector | `authorized_non_production=True` plus strict isolation checks | Never |
| Development | Explicitly authorized local test-participant media only | Separate development PostgreSQL/pgvector | Development service authentication, participant consent, test-gallery authorization | Never |

The evaluation policy remains unchanged. Development code must not call the evaluation database connector, must not set evaluation isolation variables to bypass checks, and must not import an evaluation-only persistence adapter and silently change its meaning.

The shared algorithm layer may be imported by both runtimes only after its environment dependency is made explicit. The algorithm layer must not decide whether a photograph is permitted for a runtime.

## 2. Reuse and separation matrix

| Existing component | Reuse | Required separation |
| --- | --- | --- |
| Image preprocessing and bounded image validation | Reuse the pure validation and preprocessing functions | Development limits and allowed MIME types must be configured by the development service; no production upload path is implied |
| `FaceProcessingEngine` | Reuse YuNet detection, alignment, SFace embedding, model manifest loading, and processing result types | Extract a runtime-neutral engine constructor or policy object. The engine must receive an explicit runtime policy; evaluation continues to require the current strict isolation policy |
| Similarity calculation in `Phase3GallerySearch` | Reuse the cosine-distance/scoring logic after extracting it as a pure query operation | Development search must use a development repository and development model identity; no evaluation SQL or connection helper may be reused |
| `IndexingWorker` control flow | Reuse lease/retry concepts and processing-state transitions as a library pattern | Implement a development worker against development tables and authorization rules; evaluation worker remains unchanged |
| `IndexingStore` | Do not reuse as a persistence class | It is synthetic-only and bound to `evaluation.postgres`; create `DevelopmentIndexStore` with equivalent revision fencing and gallery scope |
| `Phase3GallerySearch` repository queries | Do not reuse its SQL repository | Create `DevelopmentGallerySearch` using the development schema and the same scope/revision/deletion invariants |
| `Phase4Prototype` sessions | Reuse only UX/state concepts such as consent, expiry, query clearing, and result authorization | Do not reuse its in-memory session store or synthetic fixture assertions; create development sessions bound to a development participant and gallery |
| `evaluation.isolation` | Do not modify or call as a development bypass | Add a separate `development_runtime.py` policy that verifies local-only binding, development mode, approved roots, bounded credentials, and absence of production configuration |
| `evaluation.postgres` | No reuse | Development has a different connector, database name, role, password, and migration ledger |

## 3. Proposed directory structure

```text
ai-service/
  evaluation/                 # unchanged synthetic-only runtime
    isolation.py
    postgres.py
    engine.py                  # reusable algorithm implementation, after policy extraction
    indexing.py
    phase3_search.py
  development/
    __init__.py
    runtime_policy.py          # local-only checks; never imported by evaluation
    config.py                  # development env parsing and fail-closed checks
    postgres.py                # dedicated development DB connector
    schema.sql                 # development DB-owned schema
    consent.py                 # participant consent and withdrawal
    media.py                   # development media registration/revision/deletion
    indexing.py                # development worker and retry state
    search.py                  # gallery-scoped development search
    api.py                     # localhost-only FastAPI service
    auth.py                    # short-lived server-to-server request validation
    tests/
  Dockerfile.development
  docker-compose.development.yml
```

The development package may import algorithm-neutral modules only. It must not import `evaluation.api`, `evaluation.postgres`, or `evaluation.isolation`.

## 4. Development persistence schema

The development database is independent of Prisma and the evaluation database. It contains no foreign keys into either database. Opaque application references are copied into explicitly authorized development records only.

```sql
CREATE SCHEMA IF NOT EXISTS dev_face;

CREATE TABLE dev_face.participants (
  participant_id TEXT PRIMARY KEY,
  authorization_ref TEXT NOT NULL,
  adult_fixture BOOLEAN NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE dev_face.consent (
  consent_id UUID PRIMARY KEY,
  participant_id TEXT NOT NULL REFERENCES dev_face.participants(participant_id),
  gallery_id TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose = 'development_face_search'),
  notice_version TEXT NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL,
  withdrawn_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (participant_id, gallery_id, consent_id)
);

CREATE TABLE dev_face.galleries (
  gallery_id TEXT PRIMARY KEY,
  authorization_ref TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE dev_face.media (
  gallery_id TEXT NOT NULL REFERENCES dev_face.galleries(gallery_id),
  media_id TEXT NOT NULL,
  media_revision INTEGER NOT NULL CHECK (media_revision > 0),
  image BYTEA NOT NULL,
  checksum TEXT NOT NULL,
  authorized BOOLEAN NOT NULL,
  deleted_at TIMESTAMPTZ,
  model_id TEXT,
  model_version TEXT,
  processing_status TEXT NOT NULL CHECK (processing_status IN ('queued','processing','succeeded','partial','failed','deleted')),
  PRIMARY KEY (gallery_id, media_id),
  UNIQUE (gallery_id, media_id, media_revision)
);

CREATE TABLE dev_face.faces (
  gallery_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  media_revision INTEGER NOT NULL,
  face_index INTEGER NOT NULL CHECK (face_index >= 0),
  face_id UUID NOT NULL,
  bbox JSONB NOT NULL,
  embedding VECTOR(128) NOT NULL,
  model_id TEXT NOT NULL,
  model_version TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (gallery_id, media_id, media_revision, face_index),
  FOREIGN KEY (gallery_id, media_id) REFERENCES dev_face.media(gallery_id, media_id)
);

CREATE TABLE dev_face.index_jobs (
  job_id UUID PRIMARY KEY,
  gallery_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  media_revision INTEGER NOT NULL,
  model_id TEXT NOT NULL,
  model_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued','processing','succeeded','partial','retry','failed','cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0,
  available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  lease_until TIMESTAMPTZ,
  last_error TEXT,
  UNIQUE (gallery_id, media_id, media_revision, model_id, model_version)
);
```

The development service must use transactions and gallery locks when replacing or deleting media. A replacement increments `media_revision`, cancels or supersedes older jobs, and invalidates older face rows. Deletion marks the current record deleted and removes or tombstones its face rows before any result is returned.

## 5. API contract proposal

All endpoints are internal and bind to `127.0.0.1` only. The browser never calls them.

### Health

`GET /health` returns liveness only. `GET /ready` returns readiness only when the development database, pgvector extension, model files, and migrations are valid.

### Index media

`POST /internal/dev/v1/galleries/{galleryId}/media/{mediaId}/index`

Required authenticated server request fields:

```json
{
  "media_revision": 3,
  "image_base64": "...",
  "authorization_ref": "local-test-authorization-123",
  "model_id": "sface",
  "model_version": "2021dec"
}
```

The service verifies the signed request, development gallery authorization, positive revision, checksum/image limits, and authorization reference. It stores the image only in the development database and returns a job ID. It does not accept a browser session or visitor cookie.

### Index status

`GET /internal/dev/v1/index-jobs/{jobId}` returns status, gallery, media, revision, and model identity. It never returns embeddings.

### Consent

`POST /internal/dev/v1/galleries/{galleryId}/participants/{participantId}/consent` grants development face-search consent with a server-provided notice version and authorization reference.

`POST /internal/dev/v1/galleries/{galleryId}/participants/{participantId}/withdraw` marks consent withdrawn, clears pending queries, and deletes the participant's development query state and any development face data associated with that participant.

### Search

`POST /internal/dev/v1/galleries/{galleryId}/search`

Required fields:

```json
{
  "participant_id": "local-test-participant-1",
  "consent_id": "uuid",
  "selfie_base64": "...",
  "model_id": "sface",
  "model_version": "2021dec",
  "min_score": 0.363
}
```

The service validates active consent, participant authorization, gallery ownership, model identity, current media revision, non-deleted status, and authorization. The response contains only opaque media references and scores:

```json
{
  "gallery_id": "dev-gallery-1",
  "model": {"id": "sface", "version": "2021dec"},
  "matches": [
    {"media_id": "media-1", "media_revision": 2, "score": 0.8123}
  ]
}
```

No image bytes, embeddings, face IDs, bounding boxes, or database identifiers are returned.

## 6. Authentication and local policy

Next.js signs each request with a development-only secret held in its server environment. The signed envelope contains:

- key ID;
- method and path;
- gallery ID and operation;
- issued-at and expiry, with a short lifetime;
- nonce/request ID;
- body SHA-256.

The Python service verifies the signature, expiry, body digest, exact path, and a bounded in-memory or database-backed nonce replay record. It accepts requests only from loopback and only when `DEV_FACE_SEARCH_MODE=1`. The secret is never placed in a client bundle or sent to the browser.

The development runtime must reject production configuration names such as `DATABASE_URL`, R2 credentials, Supabase service keys, and production feature activation. Its database URL uses a dedicated variable such as `DDS_DEV_FACE_DATABASE_URL` and a dedicated role/database.

## 7. Implementation sequence

1. Extract a runtime-neutral engine policy interface while preserving the current strict evaluation default and tests.
2. Add the development policy and configuration rejection tests.
3. Add the dedicated Compose PostgreSQL/pgvector service and development migration runner.
4. Implement development consent, gallery/media mapping, revision fencing, deletion, and indexing store.
5. Implement the localhost-only FastAPI service and signed request verification.
6. Add the Next.js server client and development-only server routes.
7. Connect authorized local upload completion to development indexing only when the development mode and explicit media authorization are present.
8. Connect the private gallery search action to the development service only for an authorized development gallery/session.
9. Apply the existing Next.js result validator before constructing gallery media URLs.
10. Add PowerShell startup/readiness commands and run the complete local acceptance test with non-production fixtures.

## 8. Test strategy

### Python unit tests

- Evaluation policy still rejects missing isolation, non-Linux, network routes, root, writable root, and forbidden credentials.
- Development policy rejects production credentials, non-loopback binds, missing development authorization, expired signatures, replayed nonces, and malformed body digests.
- Engine detects zero, one, and multiple faces using authorized local fixtures.
- Development indexing persists multiple faces with the expected gallery/media/revision/model identity.
- Retry and lease recovery do not duplicate face rows.
- Replacement invalidates the old revision.
- Deletion prevents search results and removes development embeddings.
- Consent is required, withdrawal blocks future searches, and consent is gallery-scoped.
- Search rejects cross-gallery, stale, deleted, wrong-model, and unauthorized records.

### Next.js tests

- The server client never exposes its secret or URL to client bundles.
- Request signatures include the exact body digest and expire.
- Gallery token and visitor authorization are checked before a search request.
- Separate face-search consent is required and withdrawal blocks future requests.
- Returned media references are filtered through current gallery/revision/deletion validation.
- Results from another gallery are rejected.

### Acceptance evidence

The feature is not complete until a disposable local development database and Python service are started, at least ten explicitly authorized test photographs are indexed, an authorized test participant grants consent, a real test selfie produces actual scores, and the Next.js side displays only validated current media. Evaluation-only synthetic runs do not satisfy this acceptance test.

## 9. Explicit non-goals

- No production face-search activation.
- No change to `FACE_SEARCH_ENABLED=false`.
- No reuse of `GalleryVisitor.consent`.
- No reuse of the evaluation database or its credentials.
- No cross-gallery identity or embedding reuse.
- No processing of ordinary customer photographs or selfies.
- No claim of completion from health checks, schemas, or mock responses alone.
