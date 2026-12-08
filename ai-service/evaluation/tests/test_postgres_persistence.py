import os
from dataclasses import replace

import numpy as np
import pytest

psycopg = pytest.importorskip("psycopg")

from evaluation import migrate_postgres, postgres
from evaluation.engine import ProcessingCode
from evaluation.gallery import GalleryFaceRecord
from evaluation.gallery_postgres import PostgresGalleryFaceRepository


GALLERY = "synthetic-gallery"
OTHER_GALLERY = "synthetic-other"
MEDIA = "synthetic-photo"
OTHER_MEDIA = "synthetic-other-photo"
MODEL = ("sface", "2021dec")


def face(gallery=GALLERY, media=MEDIA, position=0, version=MODEL[1]):
    vector = np.zeros(128, dtype=np.float32)
    vector[position] = 1
    return GalleryFaceRecord(gallery, media, position, MODEL[0], version, ProcessingCode.OK, vector)


@pytest.fixture
def database(monkeypatch):
    if not os.getenv(postgres.URL_VARIABLE):
        pytest.skip("requires a disposable DDS_EVALUATION_POSTGRES_URL database")
    monkeypatch.setenv("APP_ENV", "evaluation")


@pytest.fixture
def repository(database):
    migrate_postgres.migrate()
    repo = PostgresGalleryFaceRepository()
    for gallery in (GALLERY, OTHER_GALLERY):
        repo.delete_gallery(gallery)
    yield repo
    for gallery in (GALLERY, OTHER_GALLERY):
        repo.delete_gallery(gallery)


def test_migration_discovery_duplicate_versions(tmp_path, monkeypatch):
    (tmp_path / "001_first.sql").touch()
    (tmp_path / "0001_duplicate.sql").touch()
    monkeypatch.setattr(migrate_postgres, "MIGRATIONS_DIR", tmp_path)
    with pytest.raises(postgres.EvaluationDatabaseError, match="duplicate"):
        migrate_postgres.discover_migrations()


@pytest.mark.parametrize("app_env, target, production_variable, error", [
    ("production", "127.0.0.1", None, "APP_ENV"),
    ("evaluation", "127.0.0.1", "AI_DATABASE_URL", "credentials"),
    ("evaluation", "127.0.0.1", "AI_MIGRATOR_DATABASE_URL", "credentials"),
    ("evaluation", "db.example.test", None, "loopback"),
])
def test_refusal_before_connect(app_env, target, production_variable, error, monkeypatch):
    url = f"postgresql://dds_face_evaluation@{target}:5432/dds_face_evaluation"
    monkeypatch.setenv("APP_ENV", app_env)
    monkeypatch.setenv(postgres.URL_VARIABLE, url)
    for name in ("DATABASE_URL", "AI_DATABASE_URL", "AI_MIGRATOR_DATABASE_URL"):
        monkeypatch.delenv(name, raising=False)
    if production_variable:
        monkeypatch.setenv(production_variable, url)
    monkeypatch.setattr(psycopg, "connect", lambda *args, **kwargs: pytest.fail("attempted database connection"))
    with pytest.raises(postgres.EvaluationDatabaseError, match=error):
        migrate_postgres.migrate()


def test_database_requires_marker(database, monkeypatch):
    monkeypatch.setattr(postgres, "DATABASE_MARKER", "different-marker")
    with pytest.raises(postgres.EvaluationDatabaseError, match="evaluation identity"):
        migrate_postgres.migrate()


def test_migration_application_checksum_and_rerun(database, tmp_path, monkeypatch):
    scripts = migrate_postgres.discover_migrations()
    assert list(scripts) == [1, 2, 3]
    assert scripts[1].parent == migrate_postgres.MIGRATIONS_DIR
    assert migrate_postgres.migrate() in ((1, 2, 3), (2, 3), (3,), ())
    assert migrate_postgres.migrate() == ()
    with postgres.connect() as connection:
        assert connection.execute(
            "SELECT to_regclass('ai_private.evaluation_face_records') IS NOT NULL"
        ).fetchone() == (True,)
    (tmp_path / scripts[1].name).write_bytes(scripts[1].read_bytes() + b"\n-- changed\n")
    (tmp_path / scripts[2].name).write_bytes(scripts[2].read_bytes())
    monkeypatch.setattr(migrate_postgres, "MIGRATIONS_DIR", tmp_path)
    with pytest.raises(postgres.EvaluationDatabaseError, match="modified evaluation migration"):
        migrate_postgres.migrate()


def test_save_load_and_filter_by_model_and_gallery(repository):
    current = face()
    older = face(position=1, version="earlier")
    repository.save_media(GALLERY, MEDIA, [current, older])
    repository.save_media(OTHER_GALLERY, MEDIA, [face(gallery=OTHER_GALLERY)])
    # A separate repository instance reads the committed records.
    reader = PostgresGalleryFaceRepository()
    assert reader.load_gallery(GALLERY) == (current, older)
    loaded, = reader.load_gallery(GALLERY, model=MODEL)
    np.testing.assert_array_equal(loaded.embedding, current.embedding)
    assert not loaded.embedding.flags.writeable
    assert reader.load_gallery(GALLERY, model=("other-model", MODEL[1])) == ()
    assert reader.load_gallery(OTHER_GALLERY) == (face(gallery=OTHER_GALLERY),)

    updated = replace(current, model_version="later")
    repository.save_media(GALLERY, MEDIA, [updated])
    assert reader.load_gallery(GALLERY) == (updated, older)
    with pytest.raises(ValueError, match="outside"):
        repository.save_media(GALLERY, MEDIA, [face(gallery=OTHER_GALLERY)])


def test_scan_replacement_zero_faces_and_failed_scan_preservation(repository):
    previous = face(position=2)
    repository.save_media(GALLERY, MEDIA, [previous])
    for status in (ProcessingCode.INVALID_IMAGE, ProcessingCode.DETECTION_FAILED, ProcessingCode.UNAUTHORIZED):
        repository.apply_scan(GALLERY, MEDIA, status)
        assert repository.load_gallery(GALLERY) == (previous,)

    good = face()
    failed = replace(face(position=1), code=ProcessingCode.EMBEDDING_FAILED, embedding=None)
    repository.apply_scan(GALLERY, MEDIA, ProcessingCode.OK, [good, failed])
    assert repository.load_gallery(GALLERY) == (good, failed)
    assert repository.load_gallery(GALLERY)[1].embedding is None
    repository.apply_scan(GALLERY, MEDIA, ProcessingCode.EMBEDDING_FAILED, [failed])
    assert repository.load_gallery(GALLERY) == (failed,)
    repository.apply_scan(GALLERY, MEDIA, ProcessingCode.NO_FACE)
    assert repository.load_gallery(GALLERY) == ()


def test_media_and_gallery_deletion_respect_scope(repository):
    other = face(gallery=OTHER_GALLERY)
    unaffected_media = face(media=OTHER_MEDIA)
    repository.save_media(GALLERY, MEDIA, [face()])
    repository.save_media(GALLERY, OTHER_MEDIA, [unaffected_media])
    repository.save_media(OTHER_GALLERY, MEDIA, [other])
    repository.delete_media(GALLERY, MEDIA)
    assert repository.load_gallery(GALLERY) == (unaffected_media,)
    repository.delete_gallery(GALLERY)
    assert repository.load_gallery(GALLERY) == ()
    assert repository.load_gallery(OTHER_GALLERY) == (other,)


@pytest.mark.parametrize("bad_embedding", [np.zeros(128), np.ones(127), np.full(128, np.nan)])
def test_failed_replacement_rolls_back_delete_and_partial_insert(repository, bad_embedding):
    previous = face(position=2)
    repository.save_media(GALLERY, MEDIA, [previous])
    invalid = replace(face(position=1), embedding=bad_embedding)
    with pytest.raises(psycopg.errors.CheckViolation if not np.any(bad_embedding) else psycopg.DataError):
        repository.apply_scan(GALLERY, MEDIA, ProcessingCode.OK, [face(), invalid])
    assert repository.load_gallery(GALLERY) == (previous,)


def test_native_migration_converts_legacy_rows_and_preserves_metadata(repository):
    scripts = migrate_postgres.discover_migrations()
    with postgres.connect() as connection, connection.transaction(force_rollback=True):
        connection.execute("DROP TABLE ai_private.evaluation_index_face_details")
        connection.execute("DROP TABLE ai_private.evaluation_face_records")
        connection.execute(scripts[1].read_text(encoding="utf-8"))
        connection.execute("""
            INSERT INTO ai_private.evaluation_face_records VALUES
                ('synthetic-legacy', 'synthetic-photo', 0, 'sface', '2021dec',
                 'ok', %s, '2026-01-01 00:00+00', '2026-02-01 00:00+00'),
                ('synthetic-legacy', 'synthetic-photo', 1, 'sface', '2021dec',
                 'embedding_failed', NULL, '2026-01-01 00:00+00', '2026-02-01 00:00+00')
        """, (face().embedding.tolist(),))
        connection.execute(scripts[2].read_text(encoding="utf-8"))
        rows = connection.execute("""
            SELECT face_index, model_version, processing_status, embedding::real[],
                   created_at::date::text, updated_at::date::text
            FROM ai_private.evaluation_face_records ORDER BY face_index
        """).fetchall()
        assert rows == [
            (0, MODEL[1], "ok", face().embedding.tolist(), "2026-01-01", "2026-02-01"),
            (1, MODEL[1], "embedding_failed", None, "2026-01-01", "2026-02-01"),
        ]


def test_pgvector_storage_and_hnsw_plan(repository):
    repository.save_media(GALLERY, MEDIA, [face()])
    with postgres.connect() as connection:
        assert connection.execute("""
            SELECT default_version IS NOT NULL, installed_version IS NOT NULL
            FROM pg_catalog.pg_available_extensions WHERE name = 'vector'
        """).fetchone() == (True, True)
        assert connection.execute("""
            SELECT ai_private.vector_dims(embedding), pg_catalog.format_type(a.atttypid, a.atttypmod)
            FROM ai_private.evaluation_face_records
            JOIN pg_catalog.pg_attribute AS a
                ON a.attrelid = 'ai_private.evaluation_face_records'::regclass AND a.attname = 'embedding'
            WHERE gallery_id = %s
        """, (GALLERY,)).fetchone() == (128, "ai_private.vector(128)")
        connection.execute("SET LOCAL enable_seqscan = off")
        connection.execute("SET LOCAL enable_sort = off")
        plan = connection.execute("""
            EXPLAIN (FORMAT JSON)
            SELECT media_id FROM ai_private.evaluation_face_records
            WHERE gallery_id = %s AND model_id = %s AND model_version = %s
              AND processing_status = 'ok' AND embedding IS NOT NULL
            ORDER BY embedding OPERATOR(ai_private.<=>) %s::real[]::ai_private.vector(128)
            LIMIT 10
        """, (GALLERY, *MODEL, face().embedding.tolist())).fetchone()[0]
        assert plan[0]["Plan"]["Plans"][0]["Index Name"] == "evaluation_face_records_cosine_hnsw"


@pytest.mark.parametrize("invalid", [np.ones(127), np.zeros(128), np.full(128, np.inf)])
def test_native_search_rejects_invalid_selfie_vectors(repository, invalid):
    with pytest.raises(ValueError, match="128-dimensional"):
        repository.search(GALLERY, MODEL, invalid, 0.363)
