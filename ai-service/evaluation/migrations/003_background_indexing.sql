-- Disposable evaluation database only. No application tables or production grants.
CREATE TABLE ai_private.evaluation_index_galleries (
    gallery_id text PRIMARY KEY CHECK (gallery_id LIKE 'synthetic-_%'),
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE ai_private.evaluation_index_media (
    gallery_id text NOT NULL REFERENCES ai_private.evaluation_index_galleries,
    media_id text NOT NULL CHECK (media_id LIKE 'synthetic-_%'),
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    desired_job uuid,
    ready boolean NOT NULL,
    authorized boolean NOT NULL,
    image bytea,
    checksum text NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (gallery_id, media_id),
    CHECK (image IS NULL OR octet_length(image) <= 26214400)
);

CREATE TABLE ai_private.evaluation_index_jobs (
    id uuid PRIMARY KEY,
    gallery_id text NOT NULL,
    media_id text NOT NULL,
    revision integer NOT NULL,
    request_key text NOT NULL CHECK (btrim(request_key) <> ''),
    model_id text NOT NULL CHECK (btrim(model_id) <> ''),
    model_version text NOT NULL CHECK (btrim(model_version) <> ''),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN
        ('pending', 'running', 'retry', 'succeeded', 'partial', 'failed', 'cancelled')),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts integer NOT NULL CHECK (max_attempts BETWEEN 1 AND 10),
    available_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    lease_token uuid,
    lease_until timestamptz,
    result_code text,
    duration_ms double precision CHECK (duration_ms >= 0 AND duration_ms < 'Infinity'::float8),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (gallery_id, media_id) REFERENCES ai_private.evaluation_index_media,
    UNIQUE (id, gallery_id, media_id),
    UNIQUE (gallery_id, media_id, revision, model_id, model_version, request_key)
);
ALTER TABLE ai_private.evaluation_index_media ADD CONSTRAINT evaluation_index_desired_job_scope
    FOREIGN KEY (desired_job, gallery_id, media_id)
        REFERENCES ai_private.evaluation_index_jobs (id, gallery_id, media_id);
CREATE INDEX evaluation_index_jobs_ready ON ai_private.evaluation_index_jobs
    (model_id, model_version, available_at) WHERE status IN ('pending', 'retry', 'running');

CREATE TABLE ai_private.evaluation_index_face_details (
    gallery_id text NOT NULL,
    media_id text NOT NULL,
    face_index integer NOT NULL,
    face_id uuid NOT NULL UNIQUE,
    job_id uuid NOT NULL REFERENCES ai_private.evaluation_index_jobs,
    bbox double precision[] NOT NULL CHECK (
        cardinality(bbox) = 4 AND array_dims(bbox) = '[1:4]' AND array_position(bbox, NULL) IS NULL
        AND bbox[1] >= 0 AND bbox[2] >= 0 AND bbox[3] > 0 AND bbox[4] > 0
        AND bbox[1] < 'Infinity'::float8 AND bbox[2] < 'Infinity'::float8
        AND bbox[3] < 'Infinity'::float8 AND bbox[4] < 'Infinity'::float8),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (gallery_id, media_id, face_index)
        REFERENCES ai_private.evaluation_face_records ON DELETE CASCADE,
    PRIMARY KEY (gallery_id, media_id, face_index)
);

CREATE TABLE ai_private.evaluation_index_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    gallery_id text NOT NULL,
    action text NOT NULL,
    job_id uuid,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

REVOKE ALL ON ai_private.evaluation_index_galleries, ai_private.evaluation_index_media,
    ai_private.evaluation_index_jobs, ai_private.evaluation_index_face_details,
    ai_private.evaluation_index_events FROM PUBLIC;
REVOKE ALL ON SEQUENCE ai_private.evaluation_index_events_id_seq FROM PUBLIC;
