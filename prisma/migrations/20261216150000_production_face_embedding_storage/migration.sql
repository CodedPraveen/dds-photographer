-- Production face-search storage foundation.
-- This migration is intentionally additive and is not activated by the
-- FACE_SEARCH_ENABLED feature flag. Apply only after production database,
-- privacy, retention, deletion, and pgvector readiness review.

CREATE EXTENSION IF NOT EXISTS vector;
CREATE SCHEMA IF NOT EXISTS face_search;

CREATE TYPE face_search.embedding_status AS ENUM (
  'PENDING',
  'READY',
  'FAILED',
  'DELETED',
  'WITHDRAWN'
);

CREATE TABLE face_search.face_embedding (
  id TEXT PRIMARY KEY,
  gallery_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  media_version_id TEXT NOT NULL,
  media_revision INTEGER NOT NULL CHECK (media_revision > 0),
  face_index INTEGER NOT NULL CHECK (face_index >= 0),
  bounding_box JSONB NOT NULL,
  embedding vector(128),
  model_id TEXT NOT NULL,
  model_version TEXT NOT NULL,
  status face_search.embedding_status NOT NULL DEFAULT 'PENDING',
  failure_code TEXT,
  deleted_at TIMESTAMPTZ,
  withdrawn_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT face_embedding_ready_requires_embedding
    CHECK (status NOT IN ('READY') OR embedding IS NOT NULL),
  CONSTRAINT face_embedding_inactive_has_timestamp
    CHECK (status NOT IN ('DELETED', 'WITHDRAWN') OR deleted_at IS NOT NULL OR withdrawn_at IS NOT NULL),
  CONSTRAINT face_embedding_gallery_fk
    FOREIGN KEY (gallery_id) REFERENCES "Gallery" (id) ON DELETE CASCADE,
  CONSTRAINT face_embedding_media_fk
    FOREIGN KEY (media_id) REFERENCES "GalleryMedia" (id) ON DELETE CASCADE,
  CONSTRAINT face_embedding_media_version_fk
    FOREIGN KEY (media_version_id) REFERENCES "MediaVersion" (id) ON DELETE CASCADE,
  CONSTRAINT face_embedding_media_revision_key
    UNIQUE (gallery_id, media_version_id, face_index, model_id, model_version)
);

CREATE INDEX face_embedding_gallery_search_idx
  ON face_search.face_embedding (gallery_id, model_id, model_version)
  WHERE status = 'READY' AND embedding IS NOT NULL;

CREATE INDEX face_embedding_media_revision_idx
  ON face_search.face_embedding (gallery_id, media_id, media_revision);

CREATE INDEX face_embedding_lifecycle_idx
  ON face_search.face_embedding (status, updated_at);

-- The application must verify the current GalleryMedia/MediaVersion revision
-- and authorization in the same transaction before inserting or publishing a
-- READY row. Raw SQL is used here because Prisma does not natively model the
-- pgvector type without an Unsupported field or a separate raw-query adapter.
