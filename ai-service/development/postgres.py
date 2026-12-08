from contextlib import contextmanager
import os

import psycopg
from psycopg.conninfo import conninfo_to_dict


URL_VARIABLE = "DDS_DEV_FACE_DATABASE_URL"


class DevelopmentDatabaseError(RuntimeError):
    pass


@contextmanager
def connection():
    if os.getenv("APP_ENV") != "development-face":
        raise DevelopmentDatabaseError("APP_ENV must be development-face")
    if any(os.getenv(name) for name in ("DATABASE_URL", "DIRECT_URL", "DDS_EVALUATION_POSTGRES_URL", "AI_DATABASE_URL")):
        raise DevelopmentDatabaseError("application and evaluation credentials must be absent")
    raw = os.getenv(URL_VARIABLE, "")
    try:
        options = conninfo_to_dict(raw)
    except psycopg.ProgrammingError:
        raise DevelopmentDatabaseError("invalid development database URL") from None
    if options.get("dbname") != "dds_face_development" or options.get("user") != "dds_face_development":
        raise DevelopmentDatabaseError("dedicated development database and role required")
    if options.get("host") not in {"127.0.0.1", "localhost", "face-db"}:
        raise DevelopmentDatabaseError("development database host is not allowed")
    with psycopg.connect(**options, connect_timeout=5) as conn:
        yield conn


@contextmanager
def transaction():
    with connection() as conn:
        with conn.transaction():
            yield conn
