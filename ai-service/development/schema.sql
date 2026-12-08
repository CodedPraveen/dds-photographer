CREATE EXTENSION IF NOT EXISTS vector;
CREATE SCHEMA IF NOT EXISTS dev_face;

CREATE TABLE IF NOT EXISTS dev_face.galleries (
  gallery_id TEXT PRIMARY KEY,
  authorization_ref TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS dev_face.participants (
  participant_id TEXT PRIMARY KEY,
  authorization_ref TEXT NOT NULL,
  adult_fixture BOOLEAN NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS dev_face.consent (
  consent_id UUID PRIMARY KEY,
  participant_id TEXT NOT NULL REFERENCES dev_face.participants(participant_id),
  gallery_id TEXT NOT NULL REFERENCES dev_face.galleries(gallery_id),
  purpose TEXT NOT NULL CHECK (purpose = 'development_face_search'),
  notice_version TEXT NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  withdrawn_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS dev_face_consent_scope_idx ON dev_face.consent(participant_id, gallery_id, active);
CREATE TABLE IF NOT EXISTS dev_face.media (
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
  PRIMARY KEY (gallery_id, media_id)
);
CREATE TABLE IF NOT EXISTS dev_face.faces (
  gallery_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  media_revision INTEGER NOT NULL,
  face_index INTEGER NOT NULL CHECK (face_index >= 0),
  face_id UUID NOT NULL,
  bbox JSONB NOT NULL,
  embedding vector(128) NOT NULL,
  model_id TEXT NOT NULL,
  model_version TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (gallery_id, media_id, media_revision, face_index),
  FOREIGN KEY (gallery_id, media_id) REFERENCES dev_face.media(gallery_id, media_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS dev_face_faces_gallery_idx ON dev_face.faces(gallery_id, media_id, media_revision);
CREATE TABLE IF NOT EXISTS dev_face.index_jobs (
  job_id UUID PRIMARY KEY,
  gallery_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  media_revision INTEGER NOT NULL,
  status TEXT NOT NULL,
  error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);
