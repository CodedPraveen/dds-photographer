-- Development-only image object store. Apply manually to photographer_media_dev
-- with pgAdmin or psql. This is separate from the Supabase Prisma database.
CREATE TABLE IF NOT EXISTS gallery_media_objects (
  object_key TEXT PRIMARY KEY,
  gallery_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 1 AND 15728640),
  sha256 CHAR(64) NOT NULL,
  content BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT gallery_media_objects_content_size_check
    CHECK (octet_length(content) = size_bytes)
);

CREATE INDEX IF NOT EXISTS gallery_media_objects_media_id_idx
  ON gallery_media_objects (media_id);

CREATE INDEX IF NOT EXISTS gallery_media_objects_gallery_id_idx
  ON gallery_media_objects (gallery_id);
