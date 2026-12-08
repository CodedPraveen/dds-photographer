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
