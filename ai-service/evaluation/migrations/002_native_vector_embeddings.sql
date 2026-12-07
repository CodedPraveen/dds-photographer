CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA ai_private;

ALTER TABLE ai_private.evaluation_face_records
    DROP CONSTRAINT evaluation_face_records_check,
    ALTER COLUMN embedding TYPE ai_private.vector(128)
        USING embedding::ai_private.vector(128),
    ADD CONSTRAINT evaluation_face_records_embedding_status_check CHECK (
        (processing_status = 'embedding_failed' AND embedding IS NULL)
        OR
        (processing_status = 'ok' AND embedding IS NOT NULL AND ai_private.vector_norm(embedding) > 0)
    );

CREATE INDEX evaluation_face_records_cosine_hnsw
    ON ai_private.evaluation_face_records
    USING hnsw (embedding ai_private.vector_cosine_ops)
    WHERE processing_status = 'ok' AND embedding IS NOT NULL;
