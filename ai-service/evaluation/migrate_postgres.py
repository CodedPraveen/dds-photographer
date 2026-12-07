"""Apply migrations to the disposable evaluation database."""

import hashlib
import re
from pathlib import Path

from .postgres import EvaluationDatabaseError, connect


MIGRATIONS_DIR = Path(__file__).with_name("migrations")
MIGRATION_NAME = re.compile(r"([0-9]{3,})_[a-z0-9_]+\.sql")


def discover_migrations():
    migrations = {}
    for path in MIGRATIONS_DIR.glob("*.sql"):
        match = MIGRATION_NAME.fullmatch(path.name)
        if not match or int(match[1]) in migrations:
            raise EvaluationDatabaseError(f"Invalid or duplicate migration: {path.name}")
        migrations[int(match[1])] = path
    if not migrations:
        raise EvaluationDatabaseError("No evaluation migrations found")
    return dict(sorted(migrations.items()))


def migrate() -> tuple[int, ...]:
    migrations = discover_migrations()
    scripts = {version: path.read_bytes() for version, path in migrations.items()}
    checksums = {version: hashlib.sha256(script).hexdigest() for version, script in scripts.items()}
    applied_now = []
    with connect() as connection, connection.transaction():
        available = connection.execute(
            "SELECT 1 FROM pg_catalog.pg_available_extensions WHERE name = 'vector' AND default_version IS NOT NULL"
        ).fetchone()
        if available is None:
            raise EvaluationDatabaseError("Install the pgvector server package in the disposable PostgreSQL instance")
        connection.execute("SELECT pg_catalog.pg_advisory_xact_lock(73421, 2)")
        extension_schema = connection.execute("""
            SELECT n.nspname FROM pg_catalog.pg_extension AS e
            JOIN pg_catalog.pg_namespace AS n ON n.oid = e.extnamespace
            WHERE e.extname = 'vector'
        """).fetchone()
        if extension_schema != ("ai_private",):
            raise EvaluationDatabaseError(
                "Provision pgvector in ai_private as the disposable database administrator before migrating"
            )
        connection.execute("CREATE SCHEMA IF NOT EXISTS ai_private")
        connection.execute("REVOKE ALL ON SCHEMA ai_private FROM PUBLIC")
        connection.execute("""
            CREATE TABLE IF NOT EXISTS ai_private.evaluation_schema_migrations (
                version integer PRIMARY KEY,
                checksum text NOT NULL,
                applied_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        """)
        applied = dict(connection.execute(
            "SELECT version, checksum FROM ai_private.evaluation_schema_migrations"
        ).fetchall())
        for version, checksum in applied.items():
            if checksums.get(version) != checksum:
                raise EvaluationDatabaseError(f"Missing or modified evaluation migration: {version:03d}")
        for version, script in scripts.items():
            if version in applied:
                continue
            if applied and version < max(applied):
                raise EvaluationDatabaseError(f"Out-of-order evaluation migration: {version:03d}")
            connection.execute(script.decode("utf-8"))
            connection.execute(
                "INSERT INTO ai_private.evaluation_schema_migrations (version, checksum) VALUES (%s, %s)",
                (version, checksums[version]),
            )
            applied_now.append(version)
    return tuple(applied_now)


if __name__ == "__main__":
    versions = migrate()
    print("Applied evaluation migrations:", ", ".join(f"{version:03d}" for version in versions) or "none")
