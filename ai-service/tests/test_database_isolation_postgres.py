"""Privilege-isolation regressions against a disposable local PostgreSQL DB."""

from __future__ import annotations

import os
from uuid import uuid4

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo

from app.db import connection as db_connection
from scripts import migrate as migration_runner


@pytest.fixture
def isolated_database():
    database_url = os.getenv("AI_ISOLATION_TEST_DATABASE_URL")
    if not database_url:
        pytest.skip("requires the disposable AI_ISOLATION_TEST_DATABASE_URL database")

    connection_options = conninfo_to_dict(database_url)
    if connection_options.get("dbname") != "ai_isolation_test":
        pytest.fail("isolation tests require database name ai_isolation_test")
    if connection_options.get("host", "localhost") not in {
        "localhost",
        "127.0.0.1",
        "::1",
    }:
        pytest.fail("isolation tests only connect to a loopback PostgreSQL host")

    suffix = uuid4().hex
    runtime_role = f"isocheck_runtime_{suffix}"
    migrator_role = f"isocheck_migrator_{suffix}"
    schema_name = f"isocheck_external_{suffix}"
    role_password = uuid4().hex
    group_roles = []

    admin = psycopg.connect(database_url, autocommit=True)
    with admin.cursor() as cursor:
        # The checker intentionally rejects PostgreSQL's default PUBLIC TEMP
        # grant; model the restricted database baseline required by runtime.
        cursor.execute(
            sql.SQL("REVOKE TEMP ON DATABASE {} FROM PUBLIC").format(
                sql.Identifier(connection_options["dbname"])
            )
        )
        cursor.execute("CREATE SCHEMA IF NOT EXISTS ai_private")
        cursor.execute(
            sql.SQL("CREATE ROLE {} LOGIN PASSWORD {}").format(
                sql.Identifier(runtime_role), sql.Literal(role_password)
            )
        )
        cursor.execute(
            sql.SQL("CREATE ROLE {} LOGIN PASSWORD {}").format(
                sql.Identifier(migrator_role), sql.Literal(role_password)
            )
        )
        cursor.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema_name)))
        cursor.execute(
            sql.SQL("GRANT USAGE ON SCHEMA ai_private TO {}, {}").format(
                sql.Identifier(runtime_role), sql.Identifier(migrator_role)
            )
        )
        cursor.execute(
            sql.SQL("GRANT CREATE ON SCHEMA ai_private TO {}").format(
                sql.Identifier(migrator_role)
            )
        )

    def connect_as(role: str) -> psycopg.Connection:
        options = dict(connection_options)
        options.update(user=role, password=role_password)
        return psycopg.connect(make_conninfo(**options))

    fixture = {
        "admin": admin,
        "connect_as": connect_as,
        "migrator_role": migrator_role,
        "runtime_role": runtime_role,
        "schema": schema_name,
        "group_roles": group_roles,
    }

    try:
        yield fixture
    finally:
        with admin.cursor() as cursor:
            cursor.execute(
                sql.SQL("DROP SCHEMA IF EXISTS {} CASCADE").format(
                    sql.Identifier(schema_name)
                )
            )
            cursor.execute(
                sql.SQL("DROP OWNED BY {}, {}").format(
                    sql.Identifier(runtime_role), sql.Identifier(migrator_role)
                )
            )
            cursor.execute(
                sql.SQL("DROP ROLE {}, {}").format(
                    sql.Identifier(runtime_role), sql.Identifier(migrator_role)
                )
            )
            for group_role in group_roles:
                cursor.execute(
                    sql.SQL("DROP ROLE {}").format(sql.Identifier(group_role))
                )
        admin.close()


def _table(fixture, name="private_data"):
    with fixture["admin"].cursor() as cursor:
        cursor.execute(
            sql.SQL("CREATE TABLE {}.{} (id integer, secret text)").format(
                sql.Identifier(fixture["schema"]), sql.Identifier(name)
            )
        )
    return sql.Identifier(fixture["schema"], name)


def _grant_schema_usage(fixture, role):
    with fixture["admin"].cursor() as cursor:
        cursor.execute(
            sql.SQL("GRANT USAGE ON SCHEMA {} TO {}").format(
                sql.Identifier(fixture["schema"]), sql.Identifier(role)
            )
        )


def _verify_runtime(fixture, monkeypatch):
    monkeypatch.setattr(
        db_connection.settings,
        "AI_RUNTIME_DATABASE_ROLE",
        fixture["runtime_role"],
    )
    with fixture["connect_as"](fixture["runtime_role"]) as connection:
        with connection.cursor() as cursor:
            return db_connection.verify_runtime_database(cursor)


def _assert_runtime_rejected(fixture, monkeypatch):
    with pytest.raises(RuntimeError, match="role|privileges|owns protected objects"):
        _verify_runtime(fixture, monkeypatch)


def _ai_relation(fixture, role, statement: str):
    name = f"protected_{uuid4().hex[:12]}"
    identifier = sql.Identifier("ai_private", name)
    with fixture["admin"].cursor() as cursor:
        cursor.execute(sql.SQL(statement).format(name=identifier))
        relation_type = "SEQUENCE" if statement.startswith("CREATE SEQUENCE") else "TABLE"
        cursor.execute(
            sql.SQL("ALTER {} {} OWNER TO {}").format(
                sql.SQL(relation_type), identifier, sql.Identifier(role)
            )
        )
    return identifier


def test_table_wide_select_is_rejected(isolated_database, monkeypatch):
    table = _table(isolated_database)
    _grant_schema_usage(isolated_database, isolated_database["runtime_role"])
    with isolated_database["admin"].cursor() as cursor:
        cursor.execute(
            sql.SQL("GRANT SELECT ON TABLE {} TO {}").format(
                table, sql.Identifier(isolated_database["runtime_role"])
            )
        )

    _assert_runtime_rejected(isolated_database, monkeypatch)


def test_column_level_select_is_rejected(isolated_database, monkeypatch):
    table = _table(isolated_database)
    _grant_schema_usage(isolated_database, isolated_database["runtime_role"])
    with isolated_database["admin"].cursor() as cursor:
        cursor.execute(
            sql.SQL("GRANT SELECT (secret) ON TABLE {} TO {}").format(
                table, sql.Identifier(isolated_database["runtime_role"])
            )
        )

    _assert_runtime_rejected(isolated_database, monkeypatch)


def test_sequence_select_is_rejected(isolated_database, monkeypatch):
    sequence = sql.Identifier(isolated_database["schema"], "private_sequence")
    with isolated_database["admin"].cursor() as cursor:
        cursor.execute(sql.SQL("CREATE SEQUENCE {}").format(sequence))
        cursor.execute(
            sql.SQL("GRANT USAGE ON SCHEMA {} TO {}").format(
                sql.Identifier(isolated_database["schema"]),
                sql.Identifier(isolated_database["runtime_role"]),
            )
        )
        cursor.execute(
            sql.SQL("GRANT SELECT ON SEQUENCE {} TO {}").format(
                sequence, sql.Identifier(isolated_database["runtime_role"])
            )
        )

    _assert_runtime_rejected(isolated_database, monkeypatch)


def test_public_select_is_rejected(isolated_database, monkeypatch):
    table = _table(isolated_database)
    with isolated_database["admin"].cursor() as cursor:
        cursor.execute(
            sql.SQL("GRANT USAGE ON SCHEMA {} TO PUBLIC").format(
                sql.Identifier(isolated_database["schema"])
            )
        )
        cursor.execute(sql.SQL("GRANT SELECT ON TABLE {} TO PUBLIC").format(table))

    _assert_runtime_rejected(isolated_database, monkeypatch)


def test_public_create_on_ai_private_is_rejected(isolated_database, monkeypatch):
    with isolated_database["admin"].cursor() as cursor:
        cursor.execute("GRANT CREATE ON SCHEMA ai_private TO PUBLIC")
    try:
        _assert_runtime_rejected(isolated_database, monkeypatch)
    finally:
        with isolated_database["admin"].cursor() as cursor:
            cursor.execute("REVOKE CREATE ON SCHEMA ai_private FROM PUBLIC")


def test_public_trigger_on_ai_private_object_is_rejected(isolated_database, monkeypatch):
    table = sql.Identifier("ai_private", f"public_trigger_{uuid4().hex[:8]}")
    with isolated_database["admin"].cursor() as cursor:
        cursor.execute(sql.SQL("CREATE TABLE {} (id integer)").format(table))
        cursor.execute(sql.SQL("GRANT TRIGGER ON TABLE {} TO PUBLIC").format(table))
    try:
        _assert_runtime_rejected(isolated_database, monkeypatch)
    finally:
        with isolated_database["admin"].cursor() as cursor:
            cursor.execute(sql.SQL("REVOKE TRIGGER ON TABLE {} FROM PUBLIC").format(table))
            cursor.execute(sql.SQL("DROP TABLE {}").format(table))


@pytest.mark.parametrize(
    "statement",
    [
        "CREATE TABLE {name} (id integer)",
        "CREATE SEQUENCE {name}",
    ],
)
def test_runtime_owned_ai_table_or_sequence_is_rejected(
    isolated_database, monkeypatch, statement
):
    _ai_relation(isolated_database, isolated_database["runtime_role"], statement)
    _assert_runtime_rejected(isolated_database, monkeypatch)


def test_runtime_owned_ai_view_is_rejected(isolated_database, monkeypatch):
    view_name = f"protected_view_{uuid4().hex[:12]}"
    with isolated_database["admin"].cursor() as cursor:
        cursor.execute(
            sql.SQL("CREATE VIEW ai_private.{} AS SELECT 1 AS value").format(
                sql.Identifier(view_name)
            )
        )
        cursor.execute(
            sql.SQL("ALTER VIEW ai_private.{} OWNER TO {}").format(
                sql.Identifier(view_name), sql.Identifier(isolated_database["runtime_role"])
            )
        )
    _assert_runtime_rejected(isolated_database, monkeypatch)


def test_runtime_ai_trigger_privilege_is_rejected(isolated_database, monkeypatch):
    table = sql.Identifier("ai_private", f"runtime_trigger_{uuid4().hex[:8]}")
    with isolated_database["admin"].cursor() as cursor:
        cursor.execute(sql.SQL("CREATE TABLE {} (id integer)").format(table))
        cursor.execute(
            sql.SQL("GRANT TRIGGER ON TABLE {} TO {}").format(
                table, sql.Identifier(isolated_database["runtime_role"])
            )
        )
    _assert_runtime_rejected(isolated_database, monkeypatch)


def _create_read_role(fixture, *, inheritable, settable, privilege="SELECT"):
    group_role = f"isocheck_group_{uuid4().hex}"
    fixture["group_roles"].append(group_role)
    runtime_role = fixture["runtime_role"]
    table = _table(fixture, f"read_target_{uuid4().hex[:8]}")
    with fixture["admin"].cursor() as cursor:
        cursor.execute(sql.SQL("CREATE ROLE {}").format(sql.Identifier(group_role)))
        cursor.execute(
            sql.SQL("GRANT USAGE ON SCHEMA {} TO {}").format(
                sql.Identifier(fixture["schema"]), sql.Identifier(group_role)
            )
        )
        cursor.execute(
            sql.SQL("GRANT {} ON TABLE {} TO {}").format(
                sql.SQL(privilege), table, sql.Identifier(group_role)
            )
        )
        cursor.execute(
            sql.SQL("GRANT {} TO {} WITH INHERIT {}, SET {}").format(
                sql.Identifier(group_role),
                sql.Identifier(runtime_role),
                sql.SQL("TRUE" if inheritable else "FALSE"),
                sql.SQL("TRUE" if settable else "FALSE"),
            )
        )
    return group_role


def test_inherited_role_select_is_rejected(isolated_database, monkeypatch):
    _create_read_role(isolated_database, inheritable=True, settable=False)
    _assert_runtime_rejected(isolated_database, monkeypatch)


def test_noninheriting_set_role_select_is_rejected(isolated_database, monkeypatch):
    _create_read_role(isolated_database, inheritable=False, settable=True)
    _assert_runtime_rejected(isolated_database, monkeypatch)


def test_noninheriting_set_role_write_is_rejected(isolated_database, monkeypatch):
    _create_read_role(
        isolated_database,
        inheritable=False,
        settable=True,
        privilege="UPDATE",
    )
    _assert_runtime_rejected(isolated_database, monkeypatch)


def test_noninheriting_nonsettable_role_is_not_effective(isolated_database, monkeypatch):
    _create_read_role(isolated_database, inheritable=False, settable=False)
    assert _verify_runtime(isolated_database, monkeypatch) is None


def test_checker_rejects_expected_role_reached_from_another_login(
    isolated_database, monkeypatch
):
    runtime_role = isolated_database["runtime_role"]
    migrator_role = isolated_database["migrator_role"]
    with isolated_database["admin"].cursor() as cursor:
        cursor.execute(
            sql.SQL("GRANT {} TO {} WITH INHERIT FALSE, SET TRUE").format(
                sql.Identifier(runtime_role), sql.Identifier(migrator_role)
            )
        )

    monkeypatch.setattr(db_connection.settings, "AI_RUNTIME_DATABASE_ROLE", runtime_role)
    with isolated_database["connect_as"](migrator_role) as connection:
        with connection.cursor() as cursor:
            cursor.execute(sql.SQL("SET ROLE {}").format(sql.Identifier(runtime_role)))
            with pytest.raises(RuntimeError, match="Unexpected database session role"):
                db_connection.verify_runtime_database(cursor)


@pytest.mark.parametrize("privilege", ["INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES"])
def test_existing_write_privileges_are_rejected(isolated_database, monkeypatch, privilege):
    table = _table(isolated_database)
    _grant_schema_usage(isolated_database, isolated_database["runtime_role"])
    with isolated_database["admin"].cursor() as cursor:
        cursor.execute(
            sql.SQL("GRANT {} ON TABLE {} TO {}").format(
                sql.SQL(privilege), table, sql.Identifier(isolated_database["runtime_role"])
            )
        )

    _assert_runtime_rejected(isolated_database, monkeypatch)


def test_outside_schema_ownership_is_rejected(isolated_database, monkeypatch):
    table = _table(isolated_database, "runtime_owned")
    with isolated_database["admin"].cursor() as cursor:
        cursor.execute(
            sql.SQL("ALTER TABLE {} OWNER TO {}").format(
                table, sql.Identifier(isolated_database["runtime_role"])
            )
        )

    _assert_runtime_rejected(isolated_database, monkeypatch)


def test_settable_role_outside_schema_create_is_rejected(isolated_database, monkeypatch):
    group_role = f"isocheck_schema_creator_{uuid4().hex}"
    isolated_database["group_roles"].append(group_role)
    with isolated_database["admin"].cursor() as cursor:
        cursor.execute(sql.SQL("CREATE ROLE {}").format(sql.Identifier(group_role)))
        cursor.execute(
            sql.SQL("GRANT CREATE ON SCHEMA {} TO {}").format(
                sql.Identifier(isolated_database["schema"]),
                sql.Identifier(group_role),
            )
        )
        cursor.execute(
            sql.SQL("GRANT {} TO {} WITH INHERIT FALSE, SET TRUE").format(
                sql.Identifier(group_role),
                sql.Identifier(isolated_database["runtime_role"]),
            )
        )

    _assert_runtime_rejected(isolated_database, monkeypatch)


@pytest.mark.parametrize("privilege", ["CREATE", "TEMP"])
def test_database_privileges_are_rejected(isolated_database, monkeypatch, privilege):
    with isolated_database["admin"].cursor() as cursor:
        cursor.execute(
            sql.SQL("GRANT {} ON DATABASE {} TO {}").format(
                sql.SQL(privilege),
                sql.Identifier(isolated_database["admin"].info.dbname),
                sql.Identifier(isolated_database["runtime_role"]),
            )
        )

    _assert_runtime_rejected(isolated_database, monkeypatch)


def test_runtime_role_with_ai_private_usage_passes(isolated_database, monkeypatch):
    assert _verify_runtime(isolated_database, monkeypatch) is None


def test_runtime_role_with_required_ai_private_dml_passes(isolated_database, monkeypatch):
    table = sql.Identifier("ai_private", f"runtime_dml_{uuid4().hex[:8]}")
    with isolated_database["admin"].cursor() as cursor:
        cursor.execute(sql.SQL("CREATE TABLE {} (id integer)").format(table))
        cursor.execute(
            sql.SQL("GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE {} TO {}").format(
                table, sql.Identifier(isolated_database["runtime_role"])
            )
        )
    assert _verify_runtime(isolated_database, monkeypatch) is None


def test_migrator_role_with_ai_private_create_passes(isolated_database, monkeypatch):
    monkeypatch.setattr(migration_runner, "EXPECTED_ROLE", isolated_database["migrator_role"])
    with isolated_database["connect_as"](isolated_database["migrator_role"]) as connection:
        with connection.cursor() as cursor:
            assert migration_runner.verify_migration_permissions(cursor) is None


def test_migrator_outside_schema_select_is_rejected(isolated_database, monkeypatch):
    table = _table(isolated_database, f"migrator_read_{uuid4().hex[:8]}")
    role = isolated_database["migrator_role"]
    _grant_schema_usage(isolated_database, role)
    with isolated_database["admin"].cursor() as cursor:
        cursor.execute(
            sql.SQL("GRANT SELECT ON TABLE {} TO {}").format(table, sql.Identifier(role))
        )
    monkeypatch.setattr(migration_runner, "EXPECTED_ROLE", role)
    with isolated_database["connect_as"](role) as connection:
        with connection.cursor() as cursor:
            with pytest.raises(RuntimeError, match="failed ai_private isolation"):
                migration_runner.verify_migration_permissions(cursor)
