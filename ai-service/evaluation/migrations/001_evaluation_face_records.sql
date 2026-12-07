CREATE TABLE ai_private.evaluation_face_records (
    gallery_id text NOT NULL CHECK (gallery_id LIKE 'synthetic-_%'),
    media_id text NOT NULL CHECK (media_id LIKE 'synthetic-_%'),
    face_index integer NOT NULL CHECK (face_index >= 0),
    model_id text NOT NULL CHECK (btrim(model_id) <> ''),
    model_version text NOT NULL CHECK (btrim(model_version) <> ''),
    processing_status text NOT NULL,
    embedding real[],
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (gallery_id, media_id, face_index),
    CHECK (
        (processing_status = 'embedding_failed' AND embedding IS NULL)
        OR
        (processing_status = 'ok' AND embedding IS NOT NULL
            AND array_dims(embedding) = '[1:128]'
            AND cardinality(embedding) = 128
            AND array_position(embedding, NULL) IS NULL
            AND array_position(embedding, 'NaN'::real) IS NULL
            AND array_position(embedding, 'Infinity'::real) IS NULL
            AND array_position(embedding, '-Infinity'::real) IS NULL
            AND embedding <> array_fill(0::real, ARRAY[128]))
    )
);

REVOKE ALL ON TABLE ai_private.evaluation_face_records FROM PUBLIC;
