import psycopg

from app.config import ConfigurationError, settings


def verify_database_isolation(
    cursor,
    expected_role: str,
    require_ai_create: bool,
    approved_schema: str = "ai_private",
) -> None:
    # PostgreSQL 16 added per-membership SET options. On older versions every
    # membership permits SET ROLE, so MEMBER is the portable equivalent.
    cursor.execute(
        "WITH RECURSIVE effective_roles(oid) AS ("
        "SELECT oid FROM pg_roles WHERE rolname = current_user "
        "UNION SELECT m.roleid FROM pg_auth_members m "
        "JOIN effective_roles e ON e.oid = m.member), "
        "settable_roles(oid) AS ("
        "SELECT candidate.oid FROM pg_roles candidate "
        "WHERE candidate.oid <> (SELECT oid FROM pg_roles WHERE rolname = session_user) "
        "AND pg_has_role(session_user, candidate.oid, "
        "CASE WHEN current_setting('server_version_num')::integer >= 160000 "
        "THEN 'SET' ELSE 'MEMBER' END)) "
        "SELECT current_user, session_user, r.rolsuper, r.rolcreaterole, r.rolcreatedb, "
        "r.rolbypassrls, "
        "(has_database_privilege(current_user, current_database(), 'CREATE') "
        "OR EXISTS (SELECT 1 FROM settable_roles sr "
        "WHERE has_database_privilege(sr.oid, current_database(), 'CREATE'))), "
        "(has_database_privilege(current_user, current_database(), 'TEMP') "
        "OR EXISTS (SELECT 1 FROM settable_roles sr "
        "WHERE has_database_privilege(sr.oid, current_database(), 'TEMP'))), "
        "(SELECT COUNT(*) FROM effective_roles e JOIN pg_roles er ON er.oid = e.oid "
        "WHERE e.oid <> r.oid AND (er.rolsuper OR er.rolcreaterole OR er.rolcreatedb OR er.rolbypassrls)), "
        "(SELECT COUNT(*) FROM pg_namespace n "
        "WHERE n.nspname NOT IN (%s, 'pg_catalog', 'information_schema') "
        "AND (n.nspowner IN (SELECT oid FROM effective_roles) "
        "OR has_schema_privilege(current_user, n.oid, 'CREATE') "
        "OR EXISTS (SELECT 1 FROM settable_roles sr "
        "WHERE has_schema_privilege(sr.oid, n.oid, 'CREATE')))), "
        "(SELECT COUNT(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
        "WHERE n.nspname NOT IN (%s, 'pg_catalog', 'information_schema') "
        "AND c.relkind IN ('r', 'p', 'v', 'f', 'm') "
        "AND (c.relowner IN (SELECT oid FROM effective_roles) "
        "OR has_table_privilege(current_user, c.oid, 'INSERT') "
        "OR has_table_privilege(current_user, c.oid, 'UPDATE') "
        "OR has_table_privilege(current_user, c.oid, 'DELETE') "
        "OR has_table_privilege(current_user, c.oid, 'TRUNCATE') "
        "OR has_table_privilege(current_user, c.oid, 'REFERENCES') "
        "OR has_any_column_privilege(current_user, c.oid, 'SELECT') "
        "OR EXISTS (SELECT 1 FROM settable_roles sr WHERE "
        "has_table_privilege(sr.oid, c.oid, 'INSERT') "
        "OR has_table_privilege(sr.oid, c.oid, 'UPDATE') "
        "OR has_table_privilege(sr.oid, c.oid, 'DELETE') "
        "OR has_table_privilege(sr.oid, c.oid, 'TRUNCATE') "
        "OR has_table_privilege(sr.oid, c.oid, 'REFERENCES') "
        "OR has_any_column_privilege(sr.oid, c.oid, 'SELECT')))), "
        "(SELECT COUNT(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
        "WHERE n.nspname NOT IN (%s, 'pg_catalog', 'information_schema') "
        "AND c.relkind = 'S' AND (c.relowner IN (SELECT oid FROM effective_roles) "
        "OR has_sequence_privilege(current_user, c.oid, 'USAGE') "
        "OR has_sequence_privilege(current_user, c.oid, 'UPDATE') "
        "OR has_sequence_privilege(current_user, c.oid, 'SELECT') "
        "OR EXISTS (SELECT 1 FROM settable_roles sr WHERE "
        "has_sequence_privilege(sr.oid, c.oid, 'USAGE') "
        "OR has_sequence_privilege(sr.oid, c.oid, 'UPDATE') "
        "OR has_sequence_privilege(sr.oid, c.oid, 'SELECT')))), "
        # Runtime may use DML on approved objects, but must never own them or
        # receive DDL-capable relation privileges. The migrator is allowed to
        # own objects it creates in ai_private as part of its approved role.
        "(SELECT COUNT(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
        "WHERE n.nspname = %s AND c.relkind IN ('r', 'p', 'v', 'f', 'm', 'S') "
        "AND (c.relowner IN (SELECT oid FROM effective_roles) "
        "OR EXISTS (SELECT 1 FROM settable_roles sr WHERE c.relowner = sr.oid))), "
        "has_schema_privilege(current_user, %s, 'USAGE'), "
        "(has_schema_privilege(current_user, %s, 'CREATE') "
        "OR EXISTS (SELECT 1 FROM settable_roles sr "
        "WHERE has_schema_privilege(sr.oid, %s, 'CREATE'))) "
        ", (SELECT COUNT(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
        "WHERE n.nspname = %s AND c.relkind IN ('r', 'p', 'v', 'f', 'm') "
        "AND (has_table_privilege(current_user, c.oid, 'TRIGGER') "
        "OR has_table_privilege(current_user, c.oid, 'TRUNCATE') "
        "OR has_table_privilege(current_user, c.oid, 'REFERENCES') "
        "OR EXISTS (SELECT 1 FROM settable_roles sr WHERE "
        "has_table_privilege(sr.oid, c.oid, 'TRIGGER') "
        "OR has_table_privilege(sr.oid, c.oid, 'TRUNCATE') "
        "OR has_table_privilege(sr.oid, c.oid, 'REFERENCES')))) "
        "FROM pg_roles r WHERE r.rolname = current_user",
        (
            approved_schema,
            approved_schema,
            approved_schema,
            approved_schema,
            approved_schema,
            approved_schema,
            approved_schema,
            approved_schema,
        ),
    )
    (
        current_user, session_user, is_superuser, can_create_role, can_create_db, bypass_rls,
        can_create_database, can_create_temp, elevated_members, outside_schema_access,
        outside_table_access, outside_other_access, in_schema_owned_objects,
        has_usage, has_create, in_schema_excess_privileges,
    ) = cursor.fetchone()
    if current_user != expected_role:
        raise RuntimeError("Unexpected database role")
    if session_user != expected_role:
        raise RuntimeError("Unexpected database session role")
    if any((is_superuser, can_create_role, can_create_db, bypass_rls,
            can_create_database, can_create_temp, elevated_members,
            outside_schema_access, outside_table_access, outside_other_access)):
        raise RuntimeError("Database role has effective privileges outside ai_private")
    if not has_usage or has_create != require_ai_create:
        raise RuntimeError(f"Database role has invalid {approved_schema} privileges")
    if not require_ai_create and in_schema_owned_objects:
        raise RuntimeError(f"Runtime role owns protected objects in {approved_schema}")
    if not require_ai_create and in_schema_excess_privileges:
        raise RuntimeError(f"Runtime role has DDL or destructive privileges in {approved_schema}")


def verify_runtime_database(cursor) -> None:
    verify_database_isolation(cursor, settings.AI_RUNTIME_DATABASE_ROLE, False, "ai_private")


def check_database_connection() -> bool:
    try:
        database_url = settings.database_url()
    except ConfigurationError as error:
        raise RuntimeError(str(error)) from error

    with psycopg.connect(
        database_url,
        connect_timeout=5,
    ) as connection:
        with connection.cursor() as cursor:
            verify_runtime_database(cursor)
            return True
