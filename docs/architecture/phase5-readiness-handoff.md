# Face Search — Phase 5 Readiness Handoff

**Status:** HANDOFF FOR OWNER REVIEW — IMPLEMENTATION NOT AUTHORIZED

**Repository/branch:** `CodedPraveen/dds-photographer` / `SFace-inte`

**Baseline reviewed:** `99d91b2` (`SFace-inte`, before this review's working-tree changes)

**Feature state:** `FACE_SEARCH_ENABLED=false`

> This document is a readiness handoff, not Phase 4 completion, Phase 5 implementation authorization, production approval, or authorization to process photographs or biometric data. The repository roadmap uses “Phase 5” for the admin dashboard and production readiness; this face-search handoff does not change that roadmap scope or move face search into the admin phase.

## 1. Existing architecture and current status

### Product and guest gallery

- DDS Photographer is a single-photographer website, not a multi-tenant SaaS product. Current media scope is photos.
- The current gallery flow uses a signed gallery link (30-day token), a required entry form, and a signed visitor cookie. The form currently requires name, mobile, email, and gallery-entry consent.
- Current code has no OTP, password, or guest account gate. Mobile and email are contact fields and are not ownership-verified. `GalleryVisitor.consent` is gallery-entry consent only.
- Current visitor cookie is HTTP-only, SameSite=Lax, scoped to `/gallery`, Secure in production, and persistent for 12 hours (`Max-Age` plus a signed server-checked 12-hour expiry). The current access token has no dedicated per-session revocation record; the server rechecks visitor existence, gallery scope, and gallery-entry consent.
- The owner-selected shared six-digit gallery PIN supersedes the earlier shared wedding-password direction for the guest flow. The PIN/QR mechanism is not implemented. PIN storage, rotation, attempt controls, throttling, and monitoring remain technical requirements without selected mechanisms or values.

### Owner preferences dated 2026-12-02

- No OTP anywhere in guest gallery access; no password or guest account required; gallery access must be possible without OTP.
- Mobile number and email are required contact information only. Neither proves identity or ownership, and neither authorizes biometric processing.
- Desired session expiry is when the browser tab closes. Browser session cookies are not tab-scoped; browsers define the end of a session and may restore session cookies. A cookie cannot reliably guarantee expiry on a particular tab-close event. The current 12-hour persistent cookie does not implement the desired behavior. Server-side expiry and revocation safeguards are required; the precise lifetime and design remain unresolved. Do not rely solely on `beforeunload` or `unload`. See [MDN's cookie guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies).

### Face search and biometric boundaries

- YuNet/SFace adapters, the processing engine, and the loopback-only face-processing API are evaluation-only. The production FastAPI app currently registers root and health/readiness routes only; no production face-search API exists.
- The AI database privilege checker and security-reference tests are present on this branch. The [security foundation verification](phase4-security-foundation-verification.md) records the isolated PostgreSQL 18.4 results and their limits. This is evidence for local regressions, not an approved production database version or a provisioned biometric database.
- No Phase 4 face-search Prisma models, SQL migrations, AI embedding tables, or production integration are present.
- Face-search consent remains separate, explicit, optional, and unchecked by default. Declining or withdrawing it does not restrict ordinary gallery access. Searcher consent does not authorize indexing that person or anyone else as a photographed subject.
- Only individually authorized photographed subjects may be indexed. Minors remain excluded until a verified guardian authorization process is established. Unknown or unauthorized faces must not be indexed.
- Selfies are memory-only; biometric information must not appear in logs. `FACE_SEARCH_ENABLED` remains false.

### Earlier approved identity design conflict

The 2026-11-30 design recorded email OTP or a signed verification link for face-search identity verification. The 2026-12-02 owner preference prohibits OTP in guest access and says mobile/email are unverified contact information only. The ordinary gallery flow requires no OTP. Whether/how identity evidence applies to optional face search is unresolved; do not use the previous OTP/link proposal as an implementation default, and do not issue face-search authorization from contact data or the gallery visitor cookie alone.

The separate owner-approved withdrawal rules remain:

- Searcher-consent withdrawal blocks that visitor's future face searches, stops new Next.js assertions, discards transient query data, and leaves ordinary gallery access available. It does not automatically delete persistent subject embeddings.
- Subject-authorization withdrawal blocks indexing/search under that authorization and deletes only embeddings matching its exact gallery and subject authorization. Unrelated authorized subjects, including people in the same images, remain untouched.
- Gallery retention expiry stops all face-search operations and deletes all embeddings scoped to that gallery, with reconciliation across required replicas, backups, and restores under the separately approved retention policy.
- Never infer a visitor-subject relationship from email, mobile, visitor ID, gallery cookie, surname, or face similarity.

## 2. Phase 4 completion audit

| Phase 4 area | Status | Evidence and remaining work |
|---|---|---|
| Database architecture | Approved logical design only; not implemented | Main Prisma/AI database ownership split and isolation direction are documented. Physical models, migrations, tables, versions, provisioning, index plan, migration/recovery evidence, and target environment remain pending. |
| Face-processing integration | Evaluation only | Model adapters and engine exist in evaluation scope. Production API/service integration is absent. Authorized real-photo accuracy validation has not been completed; evaluation fixtures do not prove real-world recognition accuracy. |
| Consent and authorization | Partially designed; operational model unresolved | Separate opt-in consent and subject authorization boundaries are approved. Exact guest face-search identity/authorization model conflicts with the no-OTP access preference. Subject/guardian evidence and verifier procedures are not operationally specified. |
| API security | Direction approved; production implementation absent | Signed server-to-server assertions through Next.js are the approved boundary. Signing algorithm, keys/rotation, lifetime, replay retention, API contracts, and production deployment are unresolved. The evaluation API is not a production API. |
| Retention and deletion | Withdrawal scopes approved; operations incomplete | Searcher, subject-authorization, and gallery deletion scopes are distinguished. Exact gallery deadline, backup/replica expiry, restore policy, visitor deletion semantics, retries, alerts, operator, and completion evidence remain unresolved. |

**Phase 4 is not complete and is not implementation-ready.** The #13 withdrawal semantics decision is resolved, but multiple owner and technical gates remain open.

The local security foundation was subsequently verified with **28 isolated PostgreSQL tests**, **32 synthetic security-reference tests**, and **266 passing AI-service tests** (4 skipped, 1 warning). These results are recorded in the [verification report](phase4-security-foundation-verification.md). They do not satisfy production database, distributed deletion, identity/authorization, API, deployment, licensing, or accuracy gates.

## 3. Unresolved owner decisions

The authoritative register is [phase4-owner-decisions.md](phase4-owner-decisions.md). Owner decisions #1–#12 and #14 remain unresolved. Decision #13 is approved; decision #16's gallery PIN preference is owner-selected. Decision #15's tab-close preference is owner-selected, while its server-side session and lifetime parameters remain unresolved. PIN storage and abuse-control details are technical requirements, not new owner-selected defaults.

1. **Face-search identity and no-OTP conflict:** whether face search requires separate identity evidence and what acceptable non-OTP authorization method, if any, may be used. No mobile/email field or ordinary gallery access is proof of ownership.
2. **Subject identity/evidence and responsibility:** how each subject and face is associated, what evidence is sufficient, who verifies it, and how challenges/corrections/withdrawals are handled.
3. **Minors:** guardian identity/authority evidence, verifier, record minimization/retention, and handling of age or authority uncertainty. Minors remain excluded until established.
4. **Consent notice/audit:** final notice text, immutable publication/version owner, event fields, audit retention, and legal holds.
5. **Gallery/backup retention:** gallery expiry start/event and duration, maximum retention, replica/backup expiry, disaster recovery, tombstone replay, and deletion completion criteria.
6. **Deletion operations:** retry schedule, alert thresholds, named operator, failed/dead-letter process, and backup deletion verification.
7. **Database environment:** target PostgreSQL and pgvector versions, provider compatibility, extension location/owner/provisioning, production isolation boundary, network/TLS, role grants, and backup topology.
8. **Vector search:** distance metric/operator, exact or ANN index strategy, representative benchmark data/size, recall/latency/resource targets, and gallery-filter query evidence.
9. **AI request security:** signing algorithm/key format, storage, rotation/revocation, assertion lifetime/clock skew, replay store and request-ID expiry, and retry/idempotency behavior.
10. **Internal API contracts:** operation set, schemas, claims-to-authorization mapping, input/output limits, errors, versioning, rate limits, and safe logging.
11. **Visitor deletion:** whether it means face-search-only erasure, ordinary visitor deletion/access revocation, or an explicit combined operation; verified visitor-subject relationships/cardinality remain unresolved and must never be inferred.
12. **Decision #12 — internal API contracts:** operation set, request/response schemas, claims-to-authorization mapping, input/output limits, errors, versioning, rate limits, and safe logging.
13. **Decision #14 — visitor deletion:** ordinary visitor deletion versus face-search-only erasure, plus verified visitor-subject relationship/cardinality. Never infer a relationship.
14. **Decision #15 — session parameters:** server-side expiry/revocation mechanism, lifetime values, logout/re-entry behavior. Browser session cookies cannot guarantee a tab-close event.
15. **Decision #16 — PIN technical controls:** protected storage, rotation/reissue, attempt limiting, throttling, and monitoring. The shared six-digit PIN selection is recorded; values and mechanisms remain unselected.
16. **Separate implementation and production authorization:** this handoff grants neither.

## 4. Required verification and testing before release consideration

All tests must use synthetic fixtures or explicitly authorized, controlled test data. No customer/visitor photos may be used without documented authorization. Synthetic tests do not establish recognition accuracy.

| Test area | Required coverage |
|---|---|
| Guest access and session | No OTP/password/account is needed for ordinary access; mobile/email validation does not mark identity verified; gallery-entry consent remains distinct; cookie flags and browser-session behavior; server-enforced expiry and revocation; tab-close/session-restore limitations; token expiry and revoked sessions. |
| Consent and authorization | Face-search consent unchecked by default, separate from gallery-entry consent, affirmative and withdrawable; declining/withdrawing leaves gallery access; contact submission never authorizes biometrics; searcher consent cannot authorize indexing any photographed subject; subject-specific evidence and authorization; unknown/unauthorized faces excluded; minors excluded until guardian process is approved. |
| Model processing | Invalid image, zero/multiple-face, detection/alignment/embedding errors; exact 128-dimensional finite nonzero embedding; similarity behavior; evaluation-only artifact integrity. Do not label embedding validity as accuracy. |
| Accuracy, FAR, FRR | After dataset authorization and licensing: predefine protocol, identity-disjoint train/calibration/evaluation splits, threshold sweeps, FAR and FRR with confidence intervals, subgroup/bias analysis, pose/lighting/quality conditions, and independent review. Owner must approve acceptable FAR/FRR and any operational threshold; none are assumed. |
| False-match handling | Verify that results are not presented as certain identity; test threshold-edge behavior, ambiguous/no-match cases, user correction/report process, and that one subject's false match cannot expose another gallery's media. Product handling and escalation policy require approval. |
| Authorization and deletion | Searcher withdrawal blocks only that visitor's new search; it does not delete subject embeddings; subject withdrawal deletes exact gallery+authorization rows only; same-photo unrelated subjects remain; media and gallery scopes; concurrent requests; idempotency; retries; pending/failed deletion blocks affected scope; visitor deletion behavior after decision #14. |
| Gallery isolation | Cross-gallery query/result rejection, gallery filter enforced in SQL for every vector strategy, media reauthorization before serving, database role privilege tests, no cross-gallery IDs or storage keys in responses. |
| API authentication and replay | Signature/algorithm allowlist, issuer/audience/operation/resource claims, expiry/clock skew, key rotation/revocation, atomic request-ID replay rejection across workers/restarts, safe retries/idempotency, browser-origin requests rejected, body/content limits, safe error behavior. |
| Performance | Model initialization, detection, alignment, embedding and end-to-end latency; vector query plans and latency by synthetic gallery size; memory/resource use and concurrent load. Set p50/p95, recall, throughput, and resource goals before pass/fail; no values are assumed. |
| Monitoring and operations | Health/readiness and dependency failure behavior; metrics and alerts for latency, errors, queue/deletion backlog, replay rejection, and failed deletion; no images, landmarks, contact fields, identity proofs, or embeddings in logs; incident, key compromise, restore, and deletion runbooks. |
| Deployment and recovery | Isolated environments, least-privilege runtime/migrator roles, secrets/key rotation, TLS/network restrictions, migration dry-run/rollback, backup restore and tombstone replay, deletion reconciliation, feature flag false by default, safe disabled-state behavior, CI evidence, and operator sign-off. |

## 5. Production-readiness gates

Do not request production activation until all gates have separate owner approval and evidence:

- Resolve owner conflicts and parameters in §3, including face-search identity, session safeguards, PIN technical controls, subject and guardian authorization, notice, retention, and deletion operations.
- Complete privacy/legal review of biometric purpose, consent, identity/contact data, subject authorization, notice, rights, retention, and backup/deletion policy.
- Verify model provenance, training-data provenance, licensing, commercial/redistribution rights, and production model authorization.
- Complete authorized real-photo accuracy evaluation, including FAR/FRR, false-match risk, subgroup analysis, confidence intervals, and owner-approved thresholds. No authorized test set means this gate is not met.
- Approve production database/pgvector versions, provisioning, roles, isolation, migration ordering/rollback, indexes, performance, backups, and restore evidence.
- Approve and security-test production API contracts, signing/key lifecycle, replay protection, network boundaries, rate limits, and authorization revalidation.
- Demonstrate correct consent and subject authorization; deletion across live database, replicas, backups, and restores; no search during pending/failed deletion; no cross-gallery results.
- Approve false-match response, guest support/correction path, monitoring/alert ownership, incident response, deployment/recovery runbooks, and operator training.
- Verify feature flag remains disabled until every gate passes and explicit production activation is separately authorized.

## 6. CI verification status

- `.github/workflows/ci.yml` implements a non-deploying PR/push quality job with pinned checkout/setup action SHAs, Node.js lint/build, Python 3.12 setup, AI-service dependency installation, hash-locked evaluation dependency installation, disposable PostgreSQL 18.4, AI-service tests, evaluation-harness tests, Python compilation, model-manifest verification, and `git diff --check`.
- Pytest is run with `-rs`, so skipped tests and their reasons are visible and are not counted as passes. The evaluation job uses synthetic fixtures and the pinned evaluation artifacts only; it does not use customer photographs, production secrets, or production databases.
- No GitHub Actions run exists for this revised workflow. The latest remote PR head is `48219c4`; GitHub shows only the Vercel Preview Comments check succeeded. The workflow is therefore an implemented local CI foundation, not successful remote CI evidence. Triggering it requires an authorized commit and push.
- Existing recorded evidence remains: PostgreSQL privilege/isolation **28 passed**, focused synthetic security **32 passed**, and full AI-service **266 passed, 4 skipped, 1 warning**. A later local run reported **237 passed, 33 skipped, 1 warning** under a different conditional-test environment. These counts must be reconciled by a captured GitHub Actions run before treating CI evidence as canonical.
- Current local CI-aligned evaluation checks reported **179 passed, 4 skipped, 1 warning**; skip reasons were printed, model manifest/checksums verified, Python compilation/lint/diff-check passed. The local Windows Next.js build could not complete because Turbopack lacked permission to create a junction for `node_modules/argon2`; this is not GitHub Actions Linux evidence and does not close the build gate.

## 7. Readiness decision

- **Handoff document:** prepared for owner review.
- **Phase 4:** not complete; documentation contains unresolved owner and technical decisions.
- **Phase 5 implementation:** not ready and not authorized by this document.
- **Production face search:** not approved; `FACE_SEARCH_ENABLED=false` remains required.
- **Scope boundary:** this handoff and the local security-reference work create no production Prisma biometric models, SQL migrations, face-search APIs, or biometric processing. The security reference prototypes and regression tests do not authorize production integration.
