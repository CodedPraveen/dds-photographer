-- Lifecycle-safe production search surface.
-- Consumers must query this view instead of face_search.face_embedding
-- directly. Historical rows remain available for controlled deletion/recovery
-- operations, but only current, authorized rows are searchable.

CREATE VIEW face_search.searchable_face_embedding AS
SELECT
  embedding.id,
  embedding.gallery_id,
  embedding.media_id,
  embedding.media_version_id,
  embedding.media_revision,
  embedding.face_index,
  embedding.bounding_box,
  embedding.embedding,
  embedding.model_id,
  embedding.model_version,
  embedding.created_at,
  embedding.updated_at
FROM face_search.face_embedding AS embedding
JOIN "Gallery" AS gallery
  ON gallery.id = embedding.gallery_id
 AND gallery."isActive" = TRUE
JOIN "GalleryMedia" AS media
  ON media.id = embedding.media_id
 AND media."galleryId" = embedding.gallery_id
 AND media."storageStatus" <> 'DELETING'
JOIN "MediaVersion" AS version
  ON version.id = embedding.media_version_id
 AND version."mediaId" = embedding.media_id
 AND version."isActive" = TRUE
LEFT JOIN "MediaTrash" AS trash
  ON trash."mediaId" = embedding.media_id
WHERE embedding.status = 'READY'
  AND embedding.embedding IS NOT NULL
  AND trash.id IS NULL;

COMMENT ON VIEW face_search.searchable_face_embedding IS
  'Only current, ready, non-deleted production face embeddings are searchable.';
