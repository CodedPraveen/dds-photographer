# Phase 3 FastAPI evaluation service

**Status:** Phase 3 is complete for synthetic development; production remains
partial and blocked. The evaluation service runs inside the existing isolated
container on `127.0.0.1:8000`.

## Architecture and lifecycle

`evaluation/api.py` is a separate FastAPI application. Uvicorn uses a fixed IPv4 loopback address, one worker, and no access logging or proxy header interpretation. Startup checks container isolation before binding. FastAPI lifespan constructs one `FaceProcessingEngine` from the packaged manifest and pinned models, reuses it across requests, and releases it on shutdown. The engine still checks its isolation on each processing call. A model initialization failure leaves `/health` available and `/ready` at `503`. A processing call that detects lost isolation also marks the service unready until restart. [FastAPI lifespan documentation](https://fastapi.tiangolo.com/advanced/events/)

| Endpoint | Behavior |
| --- | --- |
| `GET /health` | `200` with `{"status":"ok","code":"alive"}`. |
| `GET /ready` | `200` with code `ready` once the engine is initialized, or `503` with code `engine_unavailable`. |
| `POST /internal/v1/process` | Accepts raw `image/png` bytes and requires the header `X-Evaluation-Authorized: true`. Uses a 25 MiB body limit. |
| `POST /internal/v1/process/batch` | Accepts UTF-8 `application/json` with a single `images` array of 1–16 objects. Each object has `image_base64` containing standard base64 PNG bytes and `authorized_non_production` set to the JSON boolean `true`. Uses a 36 MiB limit for the entire JSON body, including base64 overhead, and at most 25 MiB of decoded PNG bytes per item. |

Both routes accept only the Phase 2 encoded image format, which is 8-bit, non-interlaced RGB PNG with `IHDR`, consecutive `IDAT`, and `IEND`. The engine checks PNG structure, dimensions, and decoded pixels. The HTTP reader rejects oversized declared bodies before receiving any body data and stops reading streamed bodies at the limit. A stalled body read returns `408 request_timeout` after 10 seconds. Only one processing request can hold the body and inference slot at a time. Additional processing requests receive `503 server_busy`. [PNG specification](https://www.w3.org/TR/png-3/)

Every processing result includes `status` and `code`. It may also include `face_count`, `detection_ms`, and `embedding_ms` when the engine has measured them. Failed items contain `status: "error"`. For a well-formed batch envelope, the HTTP response is `200` with `{"status":"ok","code":"batch_processed","results":[...]}`. Results follow input order. A missing per-image assertion, bad base64, corrupt PNG, or inference failure affects the corresponding item only. For example, an individual success response has this shape:

```json
{"status":"ok","code":"ok","face_count":1,"detection_ms":4.2,"embedding_ms":13.5}
```

| HTTP status | Codes |
| --- | --- |
| `200` | `ok`, `batch_processed`, `alive`, `ready` |
| `400` | `invalid_request`, `invalid_batch` |
| `403` | `unauthorized`, `forbidden` |
| `408` | `request_timeout` |
| `413` | `payload_too_large` |
| `415` | `unsupported_media_type` |
| `422` | `invalid_image`, `no_face`, `multiple_faces` |
| `500` | `detection_failed`, `embedding_failed`, `internal_error` |
| `503` | `engine_unavailable`, `server_busy` |

## Artifact hardening and privacy boundary

- Real OpenCV parses the ONNX graph after checking the immutable source, SHA-256, and LFS pointer signature. This verification runs before any injected adapter backend can initialize. Both pinned objects are unchanged.
- The manifests record `APPROVED_FOR_EVALUATION` and `production_authorized: false`. The runtime rejects legacy `APPROVED` entries and any attempt to set production authorization in an evaluation manifest.
- The PNG parser checks the first chunk and its CRC, consecutive image-data chunks, and exactly one terminal zero-length `IEND`. It rejects missing chunks, bad lengths or CRCs, trailing data, and unsupported chunks before OpenCV decoding.
- The application requires a loopback peer and literal loopback `Host` and rejects requests with browser origin or Fetch Metadata headers. Docker runs with `--network none` and zero published ports. There is no CORS middleware, API documentation route, or proxy forwarding. Processes in the same isolated namespace are trusted and can send requests. Per-image authorization is an assertion by that caller and carries no gallery or production consent.
- Requests and embeddings stay in process memory. The API uses in-memory body streaming and a response field allowlist. It does not serialize embeddings, landmarks, raw bytes, model paths, or exception messages. The application does not log access, image data, or credentials.

## Run locally

From the repository root, start the evaluation container in one terminal. Keep it in the foreground and stop it with Ctrl-C when finished.

```sh
docker build -f ai-service/evaluation/Dockerfile -t dds-face-eval:phase3 ai-service
docker run --rm --name dds-face-eval-phase3 --network none --read-only \
  --cap-drop=ALL --security-opt no-new-privileges --cpus=2 --memory=2g \
  --tmpfs /tmp:rw,noexec,nosuid,size=128m \
  dds-face-eval:phase3 python -m evaluation.api
```

Probe from a second terminal by running the client inside that same container:

```sh
docker exec dds-face-eval-phase3 python -c "from urllib.request import urlopen; print(urlopen('http://127.0.0.1:8000/ready').read().decode())"
```

Run the full suite in a separate disposable container with the same restrictions:

```sh
docker run --rm --network none --read-only --cap-drop=ALL \
  --security-opt no-new-privileges --cpus=2 --memory=2g \
  --tmpfs /tmp:rw,noexec,nosuid,size=128m \
  dds-face-eval:phase3 python -m pytest evaluation/tests -q -p no:cacheprovider
```

## Test coverage

- Local Docker verification passed with Python 3.12.16 and all 161 tests green. The isolation CLI passed and verified both pinned artifacts. Starlette emitted one test-only deprecation warning for its compatibility with the existing HTTPX test client.
- Phase 1 and Phase 2 coverage, including real-model artifact verification and the synthetic face-processing pipeline.
- A live Uvicorn process exercised by a client over the container's loopback socket. The tests use the existing fictional portrait, a blank image, and a two-face composite for the single and batch routes.
- Health, failed initialization, engine reuse, lost isolation, per-image authorization, content-type enforcement, declared and streamed body ceilings, timeout, batch order and error isolation, filtered responses and logs, and absence of uploaded artifacts on disk.
- Regression tests for checksum-matching malformed ONNX with injected backends, production authorization, and malformed PNG chunks. The existing GitHub evaluation workflow runs the suite with networking disabled. Hosted CI was not run from this workspace.

## Changed files

- Added `evaluation/api.py`, `evaluation/tests/test_api.py`, and this report.
- Updated `evaluation/artifacts.py`, `cli.py`, `images.py`, `yunet.py`, `sface.py`, both model manifests, `SFACE_COMPLIANCE.md`, the evaluation Dockerfile and requirements, and the artifact, engine, and real-model tests. These paths are relative to `ai-service`.
- Updated `.github/workflows/phase8-3-evaluation.yml` to run the full evaluation suite in the existing container workflow.

## Remaining limitations

SFace training-data provenance, commercial or production approval, real-photo accuracy, false-match rates, and a production similarity threshold remain unresolved. Evaluation callers need documented authorization for their non-production images. Phases 4 and 5 were not started, and PR #17 was not merged.

## Phase 3 synthetic service-foundation update

**Status:** Synthetic development only. The root `app.main:app` service is a
disabled service foundation; it does not load the face engine, accept image
bodies, issue authorization assertions, or expose face-search, indexing, or
deletion operations. `FACE_SEARCH_ENABLED` defaults to `false`, is explicitly
set to `false` by the root Compose service, and causes startup to fail if set
to true. Readiness checks service lifecycle state only and does not connect to
either application or AI databases.

The image-processing API described above remains `evaluation/api.py`. It is
available only in the isolated evaluation container, uses the synthetic
per-item evaluation assertion and synthetic image fixtures, and is not an
internal production API. It must not be treated as a production authorization
or replay-protection system.

The root service currently exposes only `/`, `/api/v1/health`, and
`/api/v1/ready`. API documentation routes are disabled. It rejects every
non-empty request body while processing is disabled, returns a bounded
structured error, adds a generated request ID and `no-store` response headers,
and logs only request ID, method, status, and duration. Uvicorn access logging
and proxy-header interpretation are disabled in the container command.

The assertion reference validator checks an injected signature verifier's
claims, issuer and audience, issue/expiry times, gallery/visitor/consent/
identity/operation/resource binding, request ID, and idempotency key. Its
`ReplayLedger` is process-local memory and is suitable only for synthetic tests.
Tests use a fixed local HMAC key; no production signing key or assertion issuer
exists. The validator is not wired into an HTTP route.

### Production decisions still open (no defaults selected)

- Signing algorithm, key format, key custody, rotation, revocation, and incident
  response.
- Assertion lifetime, clock-skew allowance, request-ID uniqueness scope, and
  replay-record retention.
- Shared durable replay storage and atomic claim behavior across service
  workers/restarts; retry and idempotency outcomes.
- Approved operation names and exact request/response/error schemas, including
  resource binding and current authorization re-checks.
- Production request and image size limits, accepted image formats, timeouts,
  concurrency, and rate limits. The root service's zero-byte body limit is a
  disabled-mode guard; evaluation API image/batch ceilings are evaluation-only
  and are not production choices.
- Network boundary, service identity, secret delivery, database access, and
  deployment/rollback evidence.

### Update files

- `app/config.py`: strict feature-flag parsing and startup refusal when enabled.
- `app/main.py`, `app/api/health.py`: lifecycle readiness, stable error
  handling, and no database readiness probe or biometric endpoints.
- `app/core/http.py`, `app/core/logging.py`: zero-body disabled-mode boundary,
  request IDs, safe response headers, and allowlisted structured logs.
- `app/security/assertions.py`: exact synthetic claim-field validation.
- `tests/test_health.py`, `tests/test_security_foundation.py`: disabled-mode,
  lifecycle, no-database, body rejection, error privacy, and claim validation
  regressions.
- `.env.example`, root `docker-compose.yml`, and `Dockerfile`: explicit disabled
  configuration and reduced Uvicorn logging/header interpretation.

No biometric schema or migration, production biometric endpoint, production
assertion issuer, real-photo inference, production DB connection, or activation
was added. Production readiness remains **BLOCKED**.
