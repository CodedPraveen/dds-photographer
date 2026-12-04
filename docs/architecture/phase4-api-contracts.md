# Phase 4 — Proposed API Contracts

**Status: PROPOSED CONTRACTS — NOT APPROVED OR IMPLEMENTED**

The routes and JSON shapes below are an engineering proposal for review, not existing endpoints. Exact signing, identity, request limits, threshold, retention, and operational parameters remain unresolved in the [owner decision register](phase4-owner-decisions.md). Do not call the evaluation service as production. `ai-service/app/main.py` currently exposes root and health/readiness only. `FACE_SEARCH_ENABLED=false`.

## Common boundary

- Browser calls only Next.js. Next.js authenticates gallery/session state, consent, identity decision, authorization, retention and deletion state, then issues a server-to-server signed assertion. AI DB is private.
- Assertions include approved issuer/audience, gallery, visitor, consent, verified identity reference, operation, `iat`, `exp`, and unique `jti`. Algorithm/key lifecycle/lifetime are unresolved. Verify allowlisted algorithm, signature, issuer, audience, expiry, operation binding and atomic replay protection.
- Do not include contact PII, PIN, photo bytes, selfie, embeddings, landmarks, match vectors or secrets in logs or error responses.
- All IDs are opaque. Responses never disclose embeddings or unauthorized gallery existence. Recheck gallery authorization before returning media through existing private media routes.
- JSON examples use placeholders only. Image transport and exact byte/dimension ceilings remain environment/contract decisions. Selfies are memory-only and only accepted after explicit consent and identity gates are approved.

## Proposed AI service routes

| Method / route                                       | Purpose and authentication                                                                                                                                                                                                                                           | Idempotency / retry                                                                                                                                   |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /internal/v1/photo-processing`                 | Index authorized gallery photo faces. Assertion operation `photo.process`; requires active gallery, subject grant, exact media eligibility and no deletion block. Request references a main-DB operation and media, delivered via approved private server mechanism. | Stable operation ID/idempotency key. Safe retry; no writes for ineligible faces.                                                                      |
| `POST /internal/v1/face-detection`                   | Optional diagnostic/internal operation; detect faces only in authorized photo processing context. Avoid standalone public detection API.                                                                                                                             | No persistent state; retry only within same authorized operation. Proposed route can be omitted if processing combines detection/alignment/embedding. |
| `POST /internal/v1/searches`                         | Initialize a search, validate signed claims and consume `jti`; selfie passed in memory after consent/identity gates. Returns opaque search ID and state.                                                                                                             | Unique `jti` prevents replay; a logical idempotency key handles network retry. Do not persist selfie/query vector.                                    |
| `POST /internal/v1/searches/{search_id}/execute`     | Run gallery-scoped search with request assertion and active consent. Metric/threshold/result semantics pending.                                                                                                                                                      | Idempotent per search operation; repeated execution must not expose wider scope.                                                                      |
| `GET /internal/v1/searches/{search_id}`              | Internal status/result media IDs only. Reauthorize current gallery, visitor, consent, and deletion state.                                                                                                                                                            | Read-only; expired/unknown IDs return generic response.                                                                                               |
| `POST /internal/v1/processing/{operation_id}/status` | Proposed worker callback to Next.js or main service; safe state/error class only. Could be replaced by polling durable main DB.                                                                                                                                      | Idempotent status transition; reject stale transition.                                                                                                |
| `DELETE /internal/v1/deletions/{operation_id}`       | Request exact gallery/subject/media scope block and deletion. Signed `delete` assertion.                                                                                                                                                                             | Required idempotency. Search remains blocked on pending/failure.                                                                                      |
| `GET /internal/v1/deletions/{operation_id}`          | Internal deletion state for reconciliation. No biometric data.                                                                                                                                                                                                       | Read-only; generic not-found.                                                                                                                         |
| `GET /health`                                        | Liveness only; no DB details. Existing AI route is `/health` under configured API prefix.                                                                                                                                                                            | No auth only if deployment health probe requires it; disclose no sensitive topology.                                                                  |
| `GET /ready`                                         | Readiness includes model/DB/extension only when implementation exists; current route checks DB isolation.                                                                                                                                                            | Health checks must not enable search or expose credentials/version inventory externally.                                                              |

### Photo processing request (illustrative)

```json
{
  "operation_id": "<opaque-operation-id>",
  "gallery_id": "<gallery-id>",
  "media_id": "<gallery-media-id>",
  "subject_authorization_id": "<active-authorization-id>",
  "eligibility_id": "<reviewed-media-subject-edge-id>",
  "model_version": "<approved-model-version>"
}
```

Response:

```json
{
  "operation_id": "<opaque-operation-id>",
  "status": "completed",
  "indexed_count": 0,
  "error_code": null
}
```

`indexed_count` must not reveal face geometry or unauthorized detections; whether even a count is returned needs privacy review. A zero count is valid. Malformed images, zero faces, multiple faces, model failures and unauthorized media use safe error/status codes. Index only faces explicitly associated with an authorized subject; ambiguity fails closed.

### Search initialization/execution (illustrative)

```http
POST /internal/v1/searches
Authorization: Bearer <signed-assertion>
Content-Type: application/json
```

```json
{
  "gallery_id": "<gallery-id>",
  "visitor_id": "<visitor-id>",
  "consent_id": "<active-consent-id>",
  "selfie": {
    "content_type": "image/jpeg",
    "data": "<in-memory upload transport pending>"
  }
}
```

Response:

```json
{
  "search_id": "<opaque-short-lived-id>",
  "status": "accepted",
  "expires_at": "<server-selected-and-owner-approved-time>"
}
```

Do not finalize `data` encoding/transport or `expires_at` until request-size, lifetime, identity and privacy parameters are approved. No upload object or database record may retain the selfie. A successful search response is paginated gallery media references:

```json
{
  "search_id": "<opaque-short-lived-id>",
  "items": [{ "media_id": "<authorized-gallery-media-id>" }],
  "next_cursor": null,
  "has_more": false
}
```

Pagination must allow retrieval of all matches in the gallery; exact ordering, page size, score threshold and scores are undecided. Prefer not to expose similarity scores to guests. Next.js resolves each ID under current private gallery authorization.

### Deletion request/status (illustrative)

```json
{
  "operation_id": "<durable-main-db-operation-id>",
  "gallery_id": "<gallery-id>",
  "scope": "subject",
  "target_ref": "<subject-authorization-id>",
  "idempotency_key": "<opaque-key>"
}
```

Response: `{"operation_id":"...","status":"pending","search_blocked":true}`. Status may be `pending`, `reconciling`, `failed`, or `completed`; completion means every approved store/replica/restore obligation is satisfied under the approved policy. Do not return partial row counts or internal SQL errors.

## Proposed error contract

Use stable safe codes, with no internal exception text:

| HTTP | Code                                           | Retry guidance                                                    |
| ---- | ---------------------------------------------- | ----------------------------------------------------------------- |
| 400  | `INVALID_REQUEST`                              | Correct request; do not retry unchanged.                          |
| 401  | `AUTHENTICATION_REQUIRED`                      | Obtain fresh assertion; rate-limit failures.                      |
| 403  | `OPERATION_NOT_AUTHORIZED`                     | Do not retry until authorization state changes. Generic response. |
| 404  | `OPERATION_NOT_FOUND`                          | Generic, avoid cross-gallery existence disclosure.                |
| 409  | `REPLAY_DETECTED` / `STATE_CONFLICT`           | Do not replay same assertion; reconcile status.                   |
| 413  | `IMAGE_TOO_LARGE`                              | Reject; limits remain to be configured.                           |
| 415  | `UNSUPPORTED_IMAGE`                            | Reject; no silent transcode of malformed input.                   |
| 422  | `FACE_COUNT_INVALID` / `IMAGE_INVALID`         | Correct input; no biometric payload in detail.                    |
| 429  | `RATE_LIMITED`                                 | Retry only after server-provided safe delay if policy approves.   |
| 503  | `FACE_SEARCH_UNAVAILABLE` / `DELETION_PENDING` | Face operations fail closed; ordinary gallery stays available.    |

## Validation and authorization order

1. Validate content type, byte limit, decode, dimensions/channels/data type, and pixel cap; malformed input fails closed.
2. Verify signed assertion and `jti` atomically; validate issuer/audience/operation/time and gallery/visitor/consent claims.
3. Re-read current gallery, visitor, consent, identity, subject eligibility, and deletion state from authoritative records or an approved signed-state protocol.
4. Verify all photo/media references are in the claimed gallery; never trust caller-supplied subject association.
5. Execute operation with bounded resource use; discard selfie/query data in `finally`-equivalent cleanup on success and failure.
6. Return only safe IDs/status. Next.js rechecks authorization before media delivery.

## Retry, idempotency and health

- Processing and deletion use durable operation IDs and idempotency keys. Queue delivery is at least once; duplicate execution must be safe.
- Search retry uses fresh assertion `jti`; the logical request must not create multiple independent searches from transport retries. Do not persist query vector to achieve idempotency.
- Deletion starts with a durable block before asynchronous cleanup. Pending or failed deletion never re-enables affected search.
- Liveness does not report biometric readiness. Readiness failure disables face operations while ordinary gallery access continues. `FACE_SEARCH_ENABLED=false` is independent and remains unchanged.
- Exact endpoint paths, API prefix, media transport, OpenAPI schemas, response retention, result pagination, page sizes, HTTP timeouts, rate limits and signing choices require owner/technical review before implementation.
