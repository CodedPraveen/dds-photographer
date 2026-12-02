# Phase 4 — Security Findings

**Original audit date:** 2026-12-02
**Scope:** AI database isolation checker, regression tests, migration runner and security implications for future Phase 4.

No PostgreSQL connection or test suite was run. Findings below are static analysis of current source and tests; the checked-in test file itself requires a disposable loopback database named `ai_isolation_test`.

## S-01 — Outside-schema SELECT gap is addressed in current checker

- **Status / severity:** Prior reported gap appears fixed in checked-out code; no remaining direct-table/sequence SELECT bypass was identified in the inspected predicates. This does not establish deployed grants or prove the test suite ran against the current target.
- **Evidence:** `ai-service/app/db/connection.py:15-20` builds effective and SETtable role sets. Lines 44-57 reject outside-schema table ownership, writes, table-wide or column-level SELECT via `has_any_column_privilege`, including privileges through settable roles. Lines 60-67 reject outside-schema sequence ownership and USAGE/UPDATE/SELECT, including settable roles. `has_*_privilege` checks also see PUBLIC grants. Existing tests at `ai-service/tests/test_database_isolation_postgres.py:147-245` cover table-wide SELECT, column-level SELECT, sequence SELECT, PUBLIC table SELECT, inherited-role SELECT and non-inheriting SET ROLE SELECT.
- **Scenario / impact:** A granted read through a direct, PUBLIC, inherited or activatable role would allow runtime to read data outside `ai_private`. Current predicate appears to fail closed for these tested grant classes.
- **Recommended fix:** Do not weaken the checker. Keep these tests as required regression coverage and run them in isolated PostgreSQL CI plus against deployment grants before any service use.
- **Required tests:** The matrix below adds missing combinations, migration-role negative checks, and intended role positive checks. Capture actual target role/ACL evidence separately.
- **Owner approval:** No new owner choice for the checker behavior; actual environment access/verification requires authorized operations.

## S-02 — Runtime table ownership/DDL within `ai_private` is not rejected

- **Severity:** P1 implementation security blocker; no face tables or production biometric data currently exist.
- **Evidence:** `connection.py:37-58` scans table ownership and DML/SELECT only for schemas _outside_ `approved_schema`. The approved-schema check at lines 70-74 validates schema USAGE and whether schema CREATE matches the role type, but does not check ownership of relations inside `ai_private` or table-level `TRIGGER`, `TRUNCATE`/DDL ownership distinctions within that schema. PostgreSQL table owner can alter/drop the table and bypass ordinary grants. A runtime role can own a table while not owning the schema and while lacking schema CREATE, so it can satisfy the present positive privilege predicate.
- **Scenario / impact:** A compromised AI service runtime or faulty migration could drop/alter the embedding table or rewrite its schema/data. This is availability and integrity exposure, and could undermine the intended separation between runtime DML and migration DDL. It is not outside-schema read access and no current biometric table exists.
- **Recommended fix:** Require that runtime owns neither `ai_private` nor any relation/sequence there, and grant only the precise table/sequence verbs the runtime needs. Keep CREATE to migrator only. Avoid checking only `has_schema_privilege`; verify object owners and DDL-capable privileges for the approved schema.
- **Required tests:** Direct runtime table owner is rejected; runtime owned sequence is rejected; runtime with ALTER/REFERENCES/TRIGGER or other excessive approved-schema privileges is rejected; intended runtime DML grant passes; migrator's approved schema CREATE passes and its intended ownership is explicitly documented; runtime cannot SET ROLE to migrator.
- **Owner approval:** Technical role matrix requires security review; the approved design already requires a restricted runtime role and separate migrator.

## S-03 — Existing PostgreSQL regressions are good but not exhaustive

- **Severity:** P2 test coverage gap.
- **Evidence:** `ai-service/tests/test_database_isolation_postgres.py` includes direct table and column SELECT, sequence SELECT, PUBLIC table-level SELECT, inherited table SELECT, SETtable non-inheriting SELECT, existing outside writes/ownership/schema/database constraints, runtime `ai_private` USAGE and migrator CREATE. It does not independently test PUBLIC column-level SELECT or sequence SELECT; nor inherited/SETtable column-level and sequence reads. Migrator is positively tested for intended CREATE but not negatively tested for outside-schema grants.
- **Scenario / impact:** A regression in a less common privilege path or a role-specific branch could escape the small set of live grant tests, despite the SQL predicate appearing broad.
- **Recommended fix:** Retain and extend isolated tests; parameterize privilege principal (runtime, PUBLIC, inherited, SETtable), object (table/column/sequence) and role (runtime/migrator), with teardown guaranteed.
- **Required tests:** See regression matrix below. Run on the supported target PostgreSQL major once selected; current CI test version alone is not a production compatibility decision.
- **Owner approval:** No product-owner choice; target version and CI/environment policy need operations approval.

## S-04 — Test fixture deliberately changes database PUBLIC TEMP baseline

- **Severity:** P2 environment assumption to verify.
- **Evidence:** `test_database_isolation_postgres.py` fixture revokes `TEMP` on the disposable database from PUBLIC before creating test roles. Checker rejects effective database TEMP privilege. This models the required restricted deployment posture but does not prove the production target has that grant revoked.
- **Scenario / impact:** If PUBLIC retains TEMP in a real database, runtime checker should fail readiness; treating a local passing fixture as production evidence could miss a deployment mismatch.
- **Recommended fix:** Keep fail-closed behavior and collect actual `PUBLIC` and role database grants from the approved environment. Make test setup assertion/documentation explicit; do not relax TEMP check to accommodate defaults.
- **Required tests:** Positive baseline verifies restricted database grants; explicit PUBLIC TEMP and runtime TEMP grants both fail; actual deployment checker output is captured without secrets.
- **Owner approval:** Environment/database administrator evidence required; no relaxation approval sought.

## S-05 — Membership-option regression syntax may not match an older target PostgreSQL

- **Severity:** P2 portability/verification gap.
- **Evidence:** `.github/workflows/ci.yml:14-15` provisions PostgreSQL 18.4. The regression helper in `test_database_isolation_postgres.py` uses `GRANT ... WITH INHERIT ..., SET ...` for per-membership options. `connection.py:15-20` contains a compatibility branch for server versions before PostgreSQL 16, but the test suite currently exercises only the PG18 job. The Phase 4 target version is unresolved.
- **Scenario / impact:** If the eventual managed database is pre-16, the existing role regression tests may fail to set up, leaving the compatibility branch unverified. This is a test portability issue, not evidence that the checked checker predicate permits unauthorized access on the tested PG18 version.
- **Recommended fix:** Once target version is selected, run the privilege suite on that exact major. If pre-16 remains supported, provide version-aware role setup using role-level `NOINHERIT` and the version's `SET ROLE` semantics; do not remove membership coverage.
- **Required tests:** Exercise inherited and non-inheriting memberships on each supported major, and assert effective privilege and SET ROLE reachability outcomes.
- **Owner approval:** Target version/support matrix requires owner/operations agreement; no checker relaxation is recommended.

## Regression matrix for next authorized checker/test task

| Principal / role         | Object and privilege                                                                                         | Expected result                                                     | Existing coverage                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------ |
| Runtime                  | Outside table `SELECT`                                                                                       | Reject                                                              | Present                                                      |
| Runtime                  | Outside column `SELECT(column)`                                                                              | Reject                                                              | Present                                                      |
| Runtime                  | Outside sequence `SELECT`                                                                                    | Reject                                                              | Present                                                      |
| PUBLIC                   | Outside table-wide `SELECT`                                                                                  | Reject                                                              | Present                                                      |
| PUBLIC                   | Outside column `SELECT(column)`                                                                              | Reject                                                              | Add                                                          |
| PUBLIC                   | Outside sequence `SELECT`                                                                                    | Reject                                                              | Add                                                          |
| Inherited role           | Table-wide `SELECT`                                                                                          | Reject                                                              | Present                                                      |
| Inherited role           | Column `SELECT`                                                                                              | Reject                                                              | Add                                                          |
| Inherited role           | Sequence `SELECT`                                                                                            | Reject                                                              | Add                                                          |
| `NOINHERIT`, SET allowed | Table/column/sequence `SELECT` via `SET ROLE`                                                                | Reject                                                              | Table-wide present; add column and sequence                  |
| `NOINHERIT`, SET denied  | No effective outside grant                                                                                   | Preserve acceptance where all other least-privilege conditions pass | Present for table SELECT                                     |
| Runtime                  | Outside INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/ownership/schema CREATE/database CREATE/TEMP/elevated roles | Reject                                                              | Existing matrix covers several; preserve all                 |
| Runtime                  | `ai_private` USAGE, no CREATE, no object ownership; intended DML only                                        | Accept                                                              | Schema USAGE positive exists; actual object grants need test |
| Runtime                  | Owns relation/sequence inside `ai_private`                                                                   | Reject                                                              | Missing; add per S-02                                        |
| Migrator                 | `ai_private` USAGE+CREATE, approved ownership pattern, no outside privileges                                 | Accept                                                              | CREATE positive exists, ownership details not fully asserted |
| Migrator                 | Outside table/column/sequence SELECT, PUBLIC/inherited/SETtable access                                       | Reject                                                              | Add role-specific negative tests                             |
| Migrator                 | No SET ROLE from runtime; runtime cannot activate migrator                                                   | Reject activation / checker failure                                 | Some wrong-login/SET ROLE coverage exists; keep it           |

The current workflow proves the test fixture on PostgreSQL 18.4 only; it does not choose the future production target.

`PUBLIC` privileges are effective for every role; tests must create the grant on a non-system schema and ensure `USAGE` makes the object reachable. Use a unique schema/role per test or fixture cleanup to avoid order dependence. Exercise sequence `SELECT` separately from `USAGE` and `UPDATE`.

## Migration runner review

`ai-service/scripts/migrate.py:21-33` discovers numerically ordered SQL files, rejects duplicate/invalid names, and hashes contents. Lines 46-54 call the isolation checker with migrator role and `require_ai_create=True`. Lines 88-144 acquire a session advisory lock, create `ai_private.schema_migrations`, compare checksums, execute each migration in its own transaction, record successful checksums, and always unlock. `ai-service/migrations/README.md` states migrations are standalone, qualified, forward-only and not run at FastAPI startup.

The migration directory currently has only `README.md`, so the runner's behavior against real Phase 4 DDL and failure/rollback sequence has not been demonstrated. Its role must be separately provisioned; the code does not create the schema or pgvector extension. Tests should also confirm an empty migration directory is a safe no-op only after metadata table prerequisites are met, and that a failed migration leaves no checksum row.

## Scope limitation

The outside-schema `SELECT` predicate is stronger than its old historical proposal text: table-wide and column-level privileges are covered by `has_any_column_privilege`, and sequence SELECT is explicit. See the dated implementation addendum below for later test evidence and the intra-schema finding disposition.

## 2026-12-02 — Security foundation implementation addendum

This dated addendum supersedes the historical status labels above only for the specific local implementation and tests recorded here. It does not claim production deployment or authorize Phase 4 structures/APIs.

- **S-01 — Closed for tested local privilege classes.** Outside-schema table-wide and column SELECT, sequence SELECT, PUBLIC SELECT, inherited grants, `SET ROLE`, ownership, writes, schema/database grants and elevated-role checks ran against an isolated PostgreSQL 18.4 local cluster. Migrator outside-schema SELECT was also rejected. Result: `tests/test_database_isolation_postgres.py` — **28 passed**.
- **S-02 — Fixed and regression-tested locally.** `ai-service/app/db/connection.py` now rejects runtime ownership of protected relations/sequences in `ai_private` and rejects runtime TRIGGER, TRUNCATE and REFERENCES privileges there, including effective and SETtable roles. Regression cases cover runtime-owned table, sequence and view, PUBLIC CREATE/TRIGGER grants, runtime TRIGGER, valid runtime USAGE/DML, and valid migrator CREATE. This does not inspect an actual deployed role or prove a production grant configuration.
- **S-03 — Requested security matrix expanded; not exhaustive across all PostgreSQL versions.** Direct, column, sequence, PUBLIC, inherited, SET ROLE, write, ownership, runtime and migrator cases were executed on PostgreSQL 18.4. Target PostgreSQL compatibility remains unresolved.
- **S-04 — Environment assumption tested only in disposable cluster.** PUBLIC TEMP was revoked on the disposable database as the fixture requires. No production database or grants were accessed.
- **S-05 — Still open.** The eventual supported PostgreSQL target/version matrix and compatibility evidence remain unselected.

The full AI-service suite completed with **266 passed, 4 skipped, 1 warning**. The warning is a Starlette `TestClient` deprecation notice. Skips are existing conditional tests; no customer image or real biometric data was used.

The local reference implementations in `ai-service/app/security/` and tests cover assertion resource binding/replay/idempotency, strict request-field allowlisting, exact active-consent binding, media-scoped pending-deletion filtering, gallery-bound deletion idempotency, synthetic gallery-scoped constraints, exact job/media/subject fencing, stale or substituted worker rejection, and independent per-face authorization. Focused reference tests: **32 passed**. These are not production signing/replay infrastructure, PostgreSQL schema/migrations, distributed transaction proof, or API enforcement. Accordingly, historical findings A-05/A-06/A-07/A-10 are addressed only as **tested reference foundations**, and remain production implementation blockers as described in the updated audit and blocker register.
