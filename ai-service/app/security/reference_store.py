"""SQLite reference prototype for gallery constraints and authorization fencing.

This synthetic store is a test model only. It is not the production PostgreSQL
schema, migration runner, cross-database transaction, or persistence adapter.
"""

from __future__ import annotations

import sqlite3
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Literal


DeletionScope = Literal["gallery", "visitor", "media", "subject"]


@dataclass(frozen=True)
class IndexLease:
    gallery_id: str
    job_id: str
    media_id: str
    subject_authorization_id: str
    generation: int


_SCHEMA = """
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS galleries (
  gallery_id TEXT PRIMARY KEY,
  active INTEGER NOT NULL CHECK (active IN (0, 1))
);
CREATE TABLE IF NOT EXISTS visitors (
  gallery_id TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  PRIMARY KEY (gallery_id, visitor_id),
  FOREIGN KEY (gallery_id) REFERENCES galleries(gallery_id)
);
CREATE TABLE IF NOT EXISTS identities (
  gallery_id TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  identity_ref TEXT NOT NULL,
  PRIMARY KEY (gallery_id, visitor_id, identity_ref),
  UNIQUE (gallery_id, identity_ref),
  FOREIGN KEY (gallery_id, visitor_id)
    REFERENCES visitors(gallery_id, visitor_id)
);
CREATE TABLE IF NOT EXISTS consents (
  gallery_id TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  consent_id TEXT NOT NULL,
  identity_ref TEXT NOT NULL,
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  PRIMARY KEY (gallery_id, visitor_id, consent_id),
  UNIQUE (gallery_id, visitor_id, consent_id, identity_ref),
  FOREIGN KEY (gallery_id, visitor_id, identity_ref)
    REFERENCES identities(gallery_id, visitor_id, identity_ref)
);
CREATE TABLE IF NOT EXISTS media (
  gallery_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  PRIMARY KEY (gallery_id, media_id),
  FOREIGN KEY (gallery_id) REFERENCES galleries(gallery_id)
);
CREATE TABLE IF NOT EXISTS subject_authorizations (
  gallery_id TEXT NOT NULL,
  authorization_id TEXT NOT NULL,
  generation INTEGER NOT NULL CHECK (generation > 0),
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  deletion_pending INTEGER NOT NULL CHECK (deletion_pending IN (0, 1)),
  PRIMARY KEY (gallery_id, authorization_id),
  FOREIGN KEY (gallery_id) REFERENCES galleries(gallery_id)
);
CREATE TABLE IF NOT EXISTS eligibility (
  gallery_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  authorization_id TEXT NOT NULL,
  generation INTEGER NOT NULL CHECK (generation > 0),
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  PRIMARY KEY (gallery_id, media_id, authorization_id),
  FOREIGN KEY (gallery_id, media_id) REFERENCES media(gallery_id, media_id),
  FOREIGN KEY (gallery_id, authorization_id)
    REFERENCES subject_authorizations(gallery_id, authorization_id)
);
CREATE TABLE IF NOT EXISTS processing_jobs (
  gallery_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  authorization_id TEXT NOT NULL,
  generation INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'cancelled')),
  PRIMARY KEY (gallery_id, job_id),
  FOREIGN KEY (gallery_id, media_id, authorization_id)
    REFERENCES eligibility(gallery_id, media_id, authorization_id)
);
CREATE TABLE IF NOT EXISTS embeddings (
  gallery_id TEXT NOT NULL,
  embedding_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  authorization_id TEXT NOT NULL,
  generation INTEGER NOT NULL,
  PRIMARY KEY (gallery_id, embedding_id),
  FOREIGN KEY (gallery_id, media_id, authorization_id)
    REFERENCES eligibility(gallery_id, media_id, authorization_id)
);
CREATE TABLE IF NOT EXISTS search_requests (
  gallery_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  consent_id TEXT NOT NULL,
  identity_ref TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation = 'search'),
  PRIMARY KEY (gallery_id, request_id),
  FOREIGN KEY (gallery_id, visitor_id, consent_id, identity_ref)
    REFERENCES consents(gallery_id, visitor_id, consent_id, identity_ref)
);
CREATE TABLE IF NOT EXISTS deletion_requests (
  gallery_id TEXT NOT NULL,
  deletion_id TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('gallery', 'visitor', 'media', 'subject')),
  visitor_id TEXT,
  media_id TEXT,
  authorization_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'completed')),
  PRIMARY KEY (gallery_id, deletion_id),
  CHECK (
    (scope = 'gallery' AND visitor_id IS NULL AND media_id IS NULL AND authorization_id IS NULL) OR
    (scope = 'visitor' AND visitor_id IS NOT NULL AND media_id IS NULL AND authorization_id IS NULL) OR
    (scope = 'media' AND visitor_id IS NULL AND media_id IS NOT NULL AND authorization_id IS NULL) OR
    (scope = 'subject' AND visitor_id IS NULL AND media_id IS NULL AND authorization_id IS NOT NULL)
  ),
  FOREIGN KEY (gallery_id) REFERENCES galleries(gallery_id),
  FOREIGN KEY (gallery_id, visitor_id) REFERENCES visitors(gallery_id, visitor_id),
  FOREIGN KEY (gallery_id, media_id) REFERENCES media(gallery_id, media_id),
  FOREIGN KEY (gallery_id, authorization_id)
    REFERENCES subject_authorizations(gallery_id, authorization_id)
);
"""


class ReferenceStore:
    def __init__(self, database: str | Path = ":memory:") -> None:
        self._lock = threading.RLock()
        self._db = sqlite3.connect(str(database), check_same_thread=False, isolation_level=None)
        self._db.execute("PRAGMA foreign_keys = ON")
        self._db.executescript(_SCHEMA)

    def close(self) -> None:
        with self._lock:
            self._db.close()

    def _run(self, sql: str, params: tuple = ()) -> sqlite3.Cursor:
        return self._db.execute(sql, params)

    def _transaction(self):
        """Context manager kept local so each state transition is serialized."""
        return _Transaction(self._db, self._lock)

    def add_gallery(self, gallery_id: str) -> None:
        with self._transaction():
            self._run("INSERT INTO galleries VALUES (?, 1)", (gallery_id,))

    def add_visitor(self, gallery_id: str, visitor_id: str) -> None:
        with self._transaction():
            self._run("INSERT INTO visitors VALUES (?, ?)", (gallery_id, visitor_id))

    def add_identity(self, gallery_id: str, visitor_id: str, identity_ref: str) -> None:
        with self._transaction():
            self._run(
                "INSERT INTO identities VALUES (?, ?, ?)",
                (gallery_id, visitor_id, identity_ref),
            )

    def grant_consent(
        self, gallery_id: str, visitor_id: str, consent_id: str, identity_ref: str
    ) -> None:
        with self._transaction():
            self._run(
                "INSERT INTO consents VALUES (?, ?, ?, ?, 1)",
                (gallery_id, visitor_id, consent_id, identity_ref),
            )

    def add_media(self, gallery_id: str, media_id: str) -> None:
        with self._transaction():
            self._run("INSERT INTO media VALUES (?, ?)", (gallery_id, media_id))

    def authorize_subject(self, gallery_id: str, authorization_id: str) -> int:
        with self._transaction():
            self._run(
                "INSERT INTO subject_authorizations VALUES (?, ?, 1, 1, 0)",
                (gallery_id, authorization_id),
            )
            return 1

    def authorize_media(
        self, gallery_id: str, media_id: str, authorization_id: str
    ) -> int:
        with self._transaction():
            row = self._run(
                "SELECT generation, active, deletion_pending FROM subject_authorizations "
                "WHERE gallery_id = ? AND authorization_id = ?",
                (gallery_id, authorization_id),
            ).fetchone()
            if row is None or row[1] != 1 or row[2] != 0:
                raise ValueError("subject_not_active")
            self._run(
                "INSERT INTO eligibility VALUES (?, ?, ?, ?, 1)",
                (gallery_id, media_id, authorization_id, row[0]),
            )
            return int(row[0])

    def start_index(
        self,
        gallery_id: str,
        job_id: str,
        media_id: str,
        authorization_id: str,
        idempotency_key: str,
    ) -> IndexLease:
        with self._transaction():
            auth = self._run(
                "SELECT generation, active, deletion_pending FROM subject_authorizations "
                "WHERE gallery_id = ? AND authorization_id = ?",
                (gallery_id, authorization_id),
            ).fetchone()
            eligibility = self._run(
                "SELECT generation, active FROM eligibility WHERE gallery_id = ? "
                "AND media_id = ? AND authorization_id = ?",
                (gallery_id, media_id, authorization_id),
            ).fetchone()
            blocked = self._pending_deletion(gallery_id, "gallery", None) or self._pending_deletion(
                gallery_id, "media", media_id
            ) or self._pending_deletion(gallery_id, "subject", authorization_id)
            if (
                auth is None or auth[1] != 1 or auth[2] != 0 or eligibility is None
                or eligibility[1] != 1 or eligibility[0] != auth[0] or blocked
            ):
                raise ValueError("index_not_authorized")
            self._run(
                "INSERT INTO processing_jobs VALUES (?, ?, ?, ?, ?, ?, 'running')",
                (gallery_id, job_id, media_id, authorization_id, auth[0], idempotency_key),
            )
            return IndexLease(gallery_id, job_id, media_id, authorization_id, int(auth[0]))

    def commit_index(self, lease: IndexLease, embedding_id: str) -> bool:
        with self._transaction():
            job = self._run(
                "SELECT generation, status, media_id, authorization_id FROM processing_jobs "
                "WHERE gallery_id = ? AND job_id = ?",
                (lease.gallery_id, lease.job_id),
            ).fetchone()
            auth = self._run(
                "SELECT generation, active, deletion_pending FROM subject_authorizations "
                "WHERE gallery_id = ? AND authorization_id = ?",
                (lease.gallery_id, lease.subject_authorization_id),
            ).fetchone()
            eligible = self._run(
                "SELECT generation, active FROM eligibility WHERE gallery_id = ? "
                "AND media_id = ? AND authorization_id = ?",
                (lease.gallery_id, lease.media_id, lease.subject_authorization_id),
            ).fetchone()
            blocked = self._pending_deletion(lease.gallery_id, "gallery", None) or self._pending_deletion(
                lease.gallery_id, "media", lease.media_id
            ) or self._pending_deletion(
                lease.gallery_id, "subject", lease.subject_authorization_id
            )
            current = (
                job is not None and job[1] == "running" and auth is not None
                and eligible is not None and auth[0] == lease.generation
                and job[0] == lease.generation and job[2] == lease.media_id
                and job[3] == lease.subject_authorization_id
                and eligible[0] == lease.generation
                and auth[1] == 1 and auth[2] == 0 and eligible[1] == 1 and not blocked
            )
            if not current:
                if job is not None and job[1] == "running":
                    self._run(
                        "UPDATE processing_jobs SET status = 'cancelled' "
                        "WHERE gallery_id = ? AND job_id = ?",
                        (lease.gallery_id, lease.job_id),
                    )
                return False
            self._run(
                "INSERT INTO embeddings VALUES (?, ?, ?, ?, ?)",
                (
                    lease.gallery_id,
                    embedding_id,
                    lease.media_id,
                    lease.subject_authorization_id,
                    lease.generation,
                ),
            )
            self._run(
                "UPDATE processing_jobs SET status = 'completed' WHERE gallery_id = ? AND job_id = ?",
                (lease.gallery_id, lease.job_id),
            )
            return True

    def request_deletion(
        self,
        gallery_id: str,
        deletion_id: str,
        scope: DeletionScope,
        target_id: str | None,
        idempotency_key: str,
    ) -> str:
        with self._transaction():
            prior = self._run(
                "SELECT gallery_id, deletion_id, scope, visitor_id, media_id, authorization_id "
                "FROM deletion_requests WHERE idempotency_key = ?",
                (idempotency_key,),
            ).fetchone()
            expected = self._deletion_targets(scope, target_id)
            if prior is not None:
                if prior[0] != gallery_id or (prior[2], prior[3], prior[4], prior[5]) != (
                    scope,
                    *expected,
                ):
                    raise ValueError("idempotency_conflict")
                return str(prior[1])

            self._run(
                "INSERT INTO deletion_requests VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')",
                (gallery_id, deletion_id, scope, *expected, idempotency_key),
            )
            if scope == "subject":
                self._run(
                    "UPDATE subject_authorizations SET generation = generation + 1, "
                    "active = 0, deletion_pending = 1 WHERE gallery_id = ? AND authorization_id = ?",
                    (gallery_id, target_id),
                )
                self._run(
                    "UPDATE eligibility SET active = 0 WHERE gallery_id = ? AND authorization_id = ?",
                    (gallery_id, target_id),
                )
                self._run(
                    "UPDATE processing_jobs SET status = 'cancelled' WHERE gallery_id = ? "
                    "AND authorization_id = ? AND status = 'running'",
                    (gallery_id, target_id),
                )
            elif scope == "media":
                self._run(
                    "UPDATE eligibility SET active = 0 WHERE gallery_id = ? AND media_id = ?",
                    (gallery_id, target_id),
                )
                self._run(
                    "UPDATE processing_jobs SET status = 'cancelled' WHERE gallery_id = ? "
                    "AND media_id = ? AND status = 'running'",
                    (gallery_id, target_id),
                )
            elif scope == "gallery":
                self._run(
                    "UPDATE subject_authorizations SET generation = generation + 1, "
                    "active = 0, deletion_pending = 1 WHERE gallery_id = ?",
                    (gallery_id,),
                )
                self._run(
                    "UPDATE eligibility SET active = 0 WHERE gallery_id = ?", (gallery_id,)
                )
                self._run(
                    "UPDATE processing_jobs SET status = 'cancelled' WHERE gallery_id = ? "
                    "AND status = 'running'",
                    (gallery_id,),
                )
            return deletion_id

    def complete_deletion(self, gallery_id: str, deletion_id: str) -> bool:
        with self._transaction():
            row = self._run(
                "SELECT scope, visitor_id, media_id, authorization_id, status "
                "FROM deletion_requests WHERE gallery_id = ? AND deletion_id = ?",
                (gallery_id, deletion_id),
            ).fetchone()
            if row is None:
                raise ValueError("deletion_not_found")
            scope, visitor_id, media_id, authorization_id, status = row
            if status == "completed":
                return True
            if scope == "subject":
                self._run(
                    "DELETE FROM embeddings WHERE gallery_id = ? AND authorization_id = ?",
                    (gallery_id, authorization_id),
                )
                self._run(
                    "UPDATE subject_authorizations SET deletion_pending = 0 "
                    "WHERE gallery_id = ? AND authorization_id = ?",
                    (gallery_id, authorization_id),
                )
            elif scope == "media":
                self._run(
                    "DELETE FROM embeddings WHERE gallery_id = ? AND media_id = ?",
                    (gallery_id, media_id),
                )
            elif scope == "gallery":
                self._run("DELETE FROM embeddings WHERE gallery_id = ?", (gallery_id,))
                self._run(
                    "UPDATE subject_authorizations SET deletion_pending = 0 WHERE gallery_id = ?",
                    (gallery_id,),
                )
                self._run("UPDATE galleries SET active = 0 WHERE gallery_id = ?", (gallery_id,))
            elif scope == "visitor":
                self._run(
                    "UPDATE consents SET active = 0 WHERE gallery_id = ? AND visitor_id = ?",
                    (gallery_id, visitor_id),
                )
            self._run(
                "UPDATE deletion_requests SET status = 'completed' "
                "WHERE gallery_id = ? AND deletion_id = ?",
                (gallery_id, deletion_id),
            )
            return True

    def create_search_request(
        self,
        gallery_id: str,
        request_id: str,
        visitor_id: str,
        consent_id: str,
        identity_ref: str,
    ) -> None:
        with self._transaction():
            if not self.search_allowed(gallery_id, visitor_id):
                raise ValueError("search_blocked")
            active_consent = self._run(
                "SELECT 1 FROM consents WHERE gallery_id = ? AND visitor_id = ? "
                "AND consent_id = ? AND identity_ref = ? AND active = 1",
                (gallery_id, visitor_id, consent_id, identity_ref),
            ).fetchone()
            if active_consent is None:
                raise ValueError("consent_not_active")
            self._run(
                "INSERT INTO search_requests VALUES (?, ?, ?, ?, ?, 'search')",
                (gallery_id, request_id, visitor_id, consent_id, identity_ref),
            )

    def searchable_embedding_ids(
        self,
        gallery_id: str,
        visitor_id: str,
        consent_id: str,
        identity_ref: str,
        authorization_id: str | None = None,
    ) -> tuple[str, ...]:
        """Return only embeddings whose gallery, visitor, consent and scope remain active."""
        with self._lock:
            if not self.search_allowed(gallery_id, visitor_id, authorization_id):
                return ()
            consent = self._run(
                "SELECT 1 FROM consents WHERE gallery_id = ? AND visitor_id = ? "
                "AND consent_id = ? AND identity_ref = ? AND active = 1",
                (gallery_id, visitor_id, consent_id, identity_ref),
            ).fetchone()
            if consent is None:
                return ()
            query = (
                "SELECT embedding_id, media_id, authorization_id FROM embeddings "
                "WHERE gallery_id = ?"
            )
            params: tuple = (gallery_id,)
            if authorization_id is not None:
                query += " AND authorization_id = ?"
                params += (authorization_id,)
            rows = self._run(query + " ORDER BY embedding_id", params).fetchall()
            return tuple(
                str(row[0])
                for row in rows
                if not self._pending_deletion(gallery_id, "media", str(row[1]))
                and not self._pending_deletion(gallery_id, "subject", str(row[2]))
            )

    def search_allowed(
        self, gallery_id: str, visitor_id: str, authorization_id: str | None = None
    ) -> bool:
        with self._lock:
            gallery = self._run(
                "SELECT active FROM galleries WHERE gallery_id = ?", (gallery_id,)
            ).fetchone()
            consent = self._run(
                "SELECT 1 FROM consents WHERE gallery_id = ? AND visitor_id = ? AND active = 1",
                (gallery_id, visitor_id),
            ).fetchone()
            blocked = self._pending_deletion(gallery_id, "gallery", None) or self._pending_deletion(
                gallery_id, "visitor", visitor_id
            )
            if gallery is None or gallery[0] != 1 or consent is None or blocked:
                return False
            if authorization_id is not None:
                auth = self._run(
                    "SELECT active, deletion_pending FROM subject_authorizations "
                    "WHERE gallery_id = ? AND authorization_id = ?",
                    (gallery_id, authorization_id),
                ).fetchone()
                if auth is None or auth[0] != 1 or auth[1] != 0 or self._pending_deletion(
                    gallery_id, "subject", authorization_id
                ):
                    return False
            return True

    def searchable_authorizations(self, gallery_id: str) -> tuple[str, ...]:
        with self._lock:
            rows = self._run(
                "SELECT authorization_id FROM subject_authorizations WHERE gallery_id = ? "
                "AND active = 1 AND deletion_pending = 0 ORDER BY authorization_id",
                (gallery_id,),
            ).fetchall()
            return tuple(
                str(row[0])
                for row in rows
                if not self._pending_deletion(gallery_id, "subject", str(row[0]))
                and not self._pending_deletion(gallery_id, "gallery", None)
            )

    def embedding_ids(self, gallery_id: str, authorization_id: str | None = None) -> tuple[str, ...]:
        with self._lock:
            if authorization_id is None:
                rows = self._run(
                    "SELECT embedding_id FROM embeddings WHERE gallery_id = ? ORDER BY embedding_id",
                    (gallery_id,),
                ).fetchall()
            else:
                rows = self._run(
                    "SELECT embedding_id FROM embeddings WHERE gallery_id = ? "
                    "AND authorization_id = ? ORDER BY embedding_id",
                    (gallery_id, authorization_id),
                ).fetchall()
            return tuple(str(row[0]) for row in rows)

    def index_status(self, gallery_id: str, job_id: str) -> str | None:
        with self._lock:
            row = self._run(
                "SELECT status FROM processing_jobs WHERE gallery_id = ? AND job_id = ?",
                (gallery_id, job_id),
            ).fetchone()
            return None if row is None else str(row[0])

    def generation(self, gallery_id: str, authorization_id: str) -> int:
        with self._lock:
            row = self._run(
                "SELECT generation FROM subject_authorizations WHERE gallery_id = ? "
                "AND authorization_id = ?",
                (gallery_id, authorization_id),
            ).fetchone()
            if row is None:
                raise ValueError("authorization_not_found")
            return int(row[0])

    def _pending_deletion(self, gallery_id: str, scope: str, target_id: str | None) -> bool:
        if scope == "gallery":
            row = self._run(
                "SELECT 1 FROM deletion_requests WHERE gallery_id = ? AND scope = 'gallery' "
                "AND status = 'pending' LIMIT 1",
                (gallery_id,),
            ).fetchone()
        elif scope == "visitor":
            row = self._run(
                "SELECT 1 FROM deletion_requests WHERE gallery_id = ? AND scope = 'visitor' "
                "AND visitor_id = ? AND status = 'pending' LIMIT 1",
                (gallery_id, target_id),
            ).fetchone()
        elif scope == "media":
            row = self._run(
                "SELECT 1 FROM deletion_requests WHERE gallery_id = ? AND scope = 'media' "
                "AND media_id = ? AND status = 'pending' LIMIT 1",
                (gallery_id, target_id),
            ).fetchone()
        else:
            row = self._run(
                "SELECT 1 FROM deletion_requests WHERE gallery_id = ? AND scope = 'subject' "
                "AND authorization_id = ? AND status = 'pending' LIMIT 1",
                (gallery_id, target_id),
            ).fetchone()
        return row is not None

    @staticmethod
    def _deletion_targets(scope: str, target_id: str | None) -> tuple[str | None, ...]:
        if scope == "gallery" and target_id is None:
            return (None, None, None)
        if scope == "visitor" and target_id:
            return (target_id, None, None)
        if scope == "media" and target_id:
            return (None, target_id, None)
        if scope == "subject" and target_id:
            return (None, None, target_id)
        raise ValueError("invalid_deletion_scope")


class _Transaction:
    def __init__(self, db: sqlite3.Connection, lock: threading.RLock) -> None:
        self._db = db
        self._lock = lock

    def __enter__(self):
        self._lock.acquire()
        try:
            self._db.execute("BEGIN IMMEDIATE")
        except Exception:
            self._lock.release()
            raise
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        try:
            self._db.execute("ROLLBACK" if exc_type else "COMMIT")
        finally:
            self._lock.release()
        return False
