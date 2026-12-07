# Native pgvector evaluation

Use synthetic inputs and a disposable PostgreSQL instance. The isolated evaluator and database share IPv4 loopback in a network namespace with no external interfaces. The database has no published ports. Build the evaluation image from the current Dockerfile. Its hash-locked dependencies include `psycopg[binary]==3.2.13`, and the image includes the evaluation SQL migrations.

From the repository root, rebuild without cached dependency layers, then use
that image for the disposable setup below. These commands use a POSIX shell.

```sh
docker build --no-cache -f ai-service/evaluation/Dockerfile -t dds-face-eval:postgres-fix ai-service
export DDS_EVAL_IMAGE=dds-face-eval:postgres-fix
```

Run the following in a Docker shell:

```sh
docker run -d --rm --network none \
  --sysctl net.ipv6.conf.all.disable_ipv6=1 \
  --sysctl net.ipv6.conf.default.disable_ipv6=1 \
  --shm-size=256m --name dds-face-pgvector-eval \
  -e POSTGRES_HOST_AUTH_METHOD=trust \
  pgvector/pgvector:pg18@sha256:38681dc6eaf55308e2a4c6de392d131652dcfac70e1263e35cd9b5ea3fe39782 \
  -c listen_addresses=127.0.0.1

docker exec dds-face-pgvector-eval pg_isready -h 127.0.0.1 -U postgres
docker exec dds-face-pgvector-eval psql -v ON_ERROR_STOP=1 -U postgres \
  -c "SELECT default_version FROM pg_available_extensions WHERE name = 'vector'" \
  -c 'CREATE ROLE dds_face_evaluation LOGIN' \
  -c 'CREATE DATABASE dds_face_evaluation OWNER dds_face_evaluation' \
  -c "COMMENT ON DATABASE dds_face_evaluation IS 'dds-disposable-face-evaluation'"
docker exec dds-face-pgvector-eval psql -v ON_ERROR_STOP=1 -U postgres -d dds_face_evaluation \
  -c 'CREATE SCHEMA ai_private AUTHORIZATION dds_face_evaluation' \
  -c 'CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA ai_private'

run_eval() {
  docker run --rm --network container:dds-face-pgvector-eval \
    --read-only --cap-drop=ALL --security-opt no-new-privileges \
    --cpus=2 --memory=2g --tmpfs /tmp:rw,noexec,nosuid,size=512m \
    -e APP_ENV=evaluation \
    -e DDS_EVALUATION_POSTGRES_URL=postgresql://dds_face_evaluation@127.0.0.1:5432/dds_face_evaluation \
    --mount "type=bind,source=$PWD/ai-service/evaluation,target=/evaluation/evaluation,readonly" \
    "$DDS_EVAL_IMAGE" "$@"
}

run_eval python -m evaluation.migrate_postgres
run_eval python -m pytest -q -rs -p no:cacheprovider evaluation/tests
run_eval python -m evaluation.benchmark_pgvector
docker stop dds-face-pgvector-eval
```

Wait for `pg_isready` to succeed before provisioning. The extension needs to be provisioned by the disposable database administrator. The migration reruns its extension declaration idempotently and the guarded evaluation login remains unprivileged.

The benchmark warms each path once and records median client round-trip time across five seeded queries, with top-10 results and `hnsw.ef_search=100`. Each generated face gets a distinct media ID so the top-10 face IDs are also the top-10 media IDs. Both scopes filter by gallery, model ID, and version. Recall uses the exact results as the denominator, including when the scoped population has fewer than ten rows. Temporary tables disappear at the end of each run.

## Recorded run

PostgreSQL 18.7, pgvector 0.8.7, seed 417. Latencies are milliseconds. Python recall was 100% in all six scopes.

| Total vectors | Eligible faces | Python array | Exact vector | Forced HNSW | HNSW recall | Default top-k plan |
| ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 1,000 | 218 | 15.58 | 0.76 | 0.77 | 100% | Scope index + sort |
| 1,000 | 9 | 0.81 | 0.48 | 0.97 | 11.1% | Scope index + sort |
| 10,000 | 2,182 | 145.25 | 1.57 | 2.16 | 76% | HNSW |
| 10,000 | 90 | 6.69 | 0.58 | 2.94 | 10% | Scope index + sort |
| 100,000 | 21,818 | 1,556.03 | 21.35 | 14.01 | 36% | HNSW |
| 100,000 | 909 | 109.80 | 1.90 | 11.51 | 8% | HNSW |

| Total vectors | Scope index per table | HNSW index | HNSW build |
| ---: | ---: | ---: | ---: |
| 1,000 | 16 KiB | 824 KiB | 0.15 s |
| 10,000 | 88 KiB | 7.94 MiB | 2.77 s |
| 100,000 | 712 KiB | 79.41 MiB | 59.42 s |

`EXPLAIN` confirmed HNSW for all the timed approximate queries. The exact benchmark used the scope B-tree and sorted the eligible rows. The approximate query applied gallery and model filters to graph candidates, which can leave the scoped result underfilled. The evaluation service uses exact thresholded aggregation to return all qualifying media. These top-k measurements use synthetic vectors and five queries per scope.

## Driver packaging verification

The earlier phase3 image omitted Psycopg because the evaluation requirements
and hash lock excluded the driver. The production AI-service requirements
already list the binary extra, but the evaluation Dockerfile installs its own
lock only. The fix adds Psycopg and its matching binary wheel at 3.2.13 with
Linux amd64/Python 3.12 wheel hashes. No production dependency file changed.
The evaluation Dockerfile and its ignore file now include migrations 001/002.

A no-cache build of `dds-face-eval:postgres-fix` succeeded. Tests ran from the
built image without a source mount, against the documented pinned pgvector
image, using an isolated network namespace and the dedicated marked database.
Psycopg reported version 3.2.13 and implementation `binary`. FastAPI, Uvicorn,
OpenCV, evaluation API/engine and PostgreSQL repository imports succeeded.
Connectivity reported PostgreSQL 18.7. Migrations 001 and 002 applied, and
migration checksum/idempotency tests passed.

- Full Docker suite — 249 passed, zero failed, zero skipped.
- Focused persistence and gallery-search PostgreSQL modules — 25 passed,
  zero failed, zero skipped. These include migrations, save/replace/read/delete,
  rollback and invalid-record cases, isolation and credential refusal tests.
- Host Python 3.13.3 suite — 224 passed, zero failed, 25 skipped because
  container, Linux symlink or disposable-database prerequisites were absent.
- Both full suites emitted the existing Starlette HTTPX TestClient deprecation
  warning. Host Psycopg was 3.3.9; rebuilt Docker used the explicit 3.2.13 pin.
- Host compilation and `git diff --check` passed. Container compilation first
  failed attempting bytecode writes on the read-only root, then passed using
  `python -X pycache_prefix=/tmp/pycache -m compileall -q evaluation` with the
  restricted tmpfs. Isolation remained enabled throughout.

The disposable database container was stopped and removed after verification.
No real biometric inputs were introduced. Production code, feature flags,
configuration and migrations were untouched. Existing unrelated working-tree
changes were preserved.
