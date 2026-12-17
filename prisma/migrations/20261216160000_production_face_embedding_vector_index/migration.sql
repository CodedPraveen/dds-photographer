-- Production face-search vector index foundation.
-- Apply only after pgvector version, memory budget, and query plans are
-- verified in staging. The index is partial so deleted/failed rows never
-- participate in similarity search.

CREATE INDEX face_embedding_ready_vector_hnsw_idx
  ON face_search.face_embedding
  USING hnsw (embedding vector_cosine_ops)
  WHERE status = 'READY' AND embedding IS NOT NULL;
