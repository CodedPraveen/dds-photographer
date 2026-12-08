# Phase 5 QR and personalized-gallery progress

Prepared 2026-12-08. **Evaluation Only: isolated synthetic prototype.**
Production QR delivery, PIN policy and personalized face-search delivery remain
Not Implemented. No QR or biometric production integration is authorized by
this document.

## Implemented prototype

`phase5_qr.py` uses OpenCV's bundled QR encoder to generate an actual PNG QR
symbol for a synthetic gallery URL. The signed token contains only a synthetic
gallery reference and random nonce; HMAC verification rejects forged values.
Generating a new QR revokes the previous active token for that gallery.
Resolution checks the signature, revocation and 30-day prototype expiry. QR
landing text explicitly says that scanning does not bypass private-gallery
authorization. Admin operations require an internal trusted
`admin_authorized=True` assertion; no production admin session is consulted.

The prototype wraps the existing Phase 4 session and Phase 3 search contract.
Search creates a temporary collection tied to the gallery and pseudonymous
synthetic visitor session. Collections expire after 15 minutes, are cleared
explicitly, and are purged by `purge()`. Retrieval requires the same session
visitor and gallery. Results are media IDs only and do not create accounts,
profiles or reusable embeddings. Deleted or otherwise ineligible media remain
subject to the existing Phase 4/3 authorization checks when served.

The internal FastAPI app has no OpenAPI or public launcher, rejects non-loopback
clients, sets `no-store`, and exposes only evaluator routes. It is not mounted
under Next.js and does not change existing private-gallery authorization,
visitor cookies, Prisma schema, production worker, BullMQ, APIs or flags.

## Journey and provisional decisions

The evaluator can generate a gallery QR, resolve its landing URL, issue a Phase
4 synthetic session, complete provisional NOT APPROVED consent, upload a
synthetic selfie, search the selected gallery, and retain a temporary result
collection. It supports empty results, search pagination through Phase 4,
clear, withdrawal and expiry. The admin view is represented by internal JSON
and QR PNG data rather than a production admin page.

Token lifetime, HMAC format, URL base, 30-day QR expiry, 15-minute result
expiry, in-memory storage and admin assertion are evaluator choices only. The
owner has not approved the QR URL shape, revocation store, PIN/credential flow,
expiry/extension policy, admin UI, result semantics, media download policy or
operational statistics. No PIN was invented or changed. Existing gallery
authorization remains the required production boundary.

## Tests and limitations

`test_phase5_qr.py` covers real QR PNG generation, signed-token tampering,
expiry, revocation, regeneration, admin authorization, result collection
isolation, clearing, expiry and internal route behavior. The tests use only
synthetic IDs and controlled search responses. Phase 5 does not add a new
database migration; the in-memory lifecycle intentionally cannot demonstrate
production retention, backup deletion, cross-process revocation, or durable
admin audit evidence.

Future reusable customer face profiles, account-based embeddings, automatic
identification across galleries, and production biometric APIs are explicitly
out of scope.

## Remaining gates

Before production implementation, approve the QR/link and PIN policy, identity
and visitor authorization contract, gallery expiry/revocation semantics,
admin role/audit integration, consent and retention wording, result/download
behavior, deletion and backup reconciliation, model/threshold evidence,
capacity and abuse controls, and the full security/privacy/legal review. Keep
`FACE_SEARCH_ENABLED=false`; ordinary private-gallery browsing must remain
available without face search.
