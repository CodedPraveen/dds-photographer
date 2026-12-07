"""Connection boundary for the disposable synthetic evaluation database."""

import os

import psycopg
from psycopg.conninfo import conninfo_to_dict


DATABASE_NAME = "dds_face_evaluation"
DATABASE_MARKER = "dds-disposable-face-evaluation"
URL_VARIABLE = "DDS_EVALUATION_POSTGRES_URL"


class EvaluationDatabaseError(RuntimeError):
    pass


def connect():
    if os.getenv("APP_ENV") != "evaluation":
        raise EvaluationDatabaseError("APP_ENV must be evaluation")
    if any(os.getenv(name) for name in ("AI_DATABASE_URL", "AI_MIGRATOR_DATABASE_URL", "DATABASE_URL")):
        raise EvaluationDatabaseError("Application database credentials must be absent")
    if any(name.upper().startswith("PG") for name in os.environ):
        raise EvaluationDatabaseError("Remove libpq environment overrides")
    try:
        options = conninfo_to_dict(os.getenv(URL_VARIABLE, ""))
    except psycopg.ProgrammingError:
        raise EvaluationDatabaseError("Invalid evaluation database configuration") from None
    if (
        options.keys() - {"host", "port", "dbname", "user", "password"}
        or options.get("host") != "127.0.0.1"
        or options.get("dbname") != DATABASE_NAME
        or options.get("user") != DATABASE_NAME
        or not options.get("port", "").isascii()
        or not options["port"].isdecimal()
        or not 1024 <= int(options["port"]) <= 65535
    ):
        raise EvaluationDatabaseError("A dedicated loopback evaluation database is required")

    connection = psycopg.connect(**options, connect_timeout=5, options="-c search_path=pg_catalog")
    try:
        with connection.transaction():
            identity = connection.execute(
                """
                SELECT current_database(), current_user, session_user,
                       pg_catalog.shobj_description(d.oid, 'pg_database'),
                       d.datdba = r.oid, r.rolsuper, r.rolcreaterole,
                       r.rolcreatedb, r.rolbypassrls
                FROM pg_catalog.pg_database AS d
                JOIN pg_catalog.pg_roles AS r ON r.rolname = current_user
                WHERE d.datname = current_database()
                """
            ).fetchone()
            expected = (DATABASE_NAME, DATABASE_NAME, DATABASE_NAME, DATABASE_MARKER,
                        True, False, False, False, False)
            if identity != expected:
                raise EvaluationDatabaseError("Database is missing the dedicated evaluation identity")
    except BaseException:
        connection.close()
        raise
    return connection
