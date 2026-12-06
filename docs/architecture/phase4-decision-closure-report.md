# Phase 4 Decision-Closure Report

**Status:** Decision closure required; **Phase 4 is not ready for implementation**.
This report records current approvals and outstanding decisions. It does not
select defaults or authorize Phase 4 code, database structures, migrations,
production APIs, real-photo processing, or activation.

**Prepared:** 2026-12-05  
**Sources:** [Phase 4 owner decisions](phase4-owner-decisions.md) and
[Phase 4 final blocker register](phase4-final-blocker-register.md).

## Phase status

| Phase | Status |
|---|---|
| Phase 1 | Complete for evaluation |
| Phase 2 | Complete for evaluation |
| Phase 3 | Complete for synthetic development; partial for production |
| Phase 4 | Not ready for implementation |
| Phase 5 | Partial; production readiness blocked |

### Source reconciliation

The earlier text in `phase4-readiness-audit.md` says email OTP or a signed link
was approved. Its later 2026-12-02 owner-preference and integrated-audit
addenda preserve that as historical context, record no OTP for ordinary guest
access, and leave face-search identity/authorization unresolved. This report
follows the current owner register and the consolidated master plan: Decision
#1 remains open. No identity method is inferred or approved here.

## Approved and owner-selected decisions

### Approved constraints and design decisions

- Keep `FACE_SEARCH_ENABLED=false`. Design approval does not authorize
  implementation or production activation.
- Face-search consent is separate from gallery-entry consent, optional,
  affirmative, unchecked by default, and must not gate ordinary gallery access.
- Only individually authorized photographed subjects may be indexed. A
  searcher's selfie consent does not authorize indexing other people. Unknown,
  unauthorized, or uncertain faces are excluded. Minors remain excluded until
  a guardian policy is resolved and approved.
- Do not infer identity or relationships from gallery access, a PIN, contact
  information, visitor ID, cookie, surname, or face similarity.
- Selfies are memory-only. Searcher-consent withdrawal blocks that visitor's
  searches and discards transient query data; it does not by itself delete
  photographed-subject embeddings. Pending or failed deletion blocks the
  affected search/indexing scope.
- Main application records use Prisma; the private AI store is a separate
  PostgreSQL `ai_private` schema with pgvector and 128-dimensional embeddings.
  AI runtime permissions are restricted; extension provisioning is for an
  authorized administrator. These choices do not mean the structures are
  implemented or provisioned.
- AI operations are server-to-server through the Next.js authorization
  gateway. Browsers must not call internal AI operations or access the AI
  database. Assertions carry issuer, audience, gallery, visitor, consent,
  verified-identity reference, operation, issue/expiry times, and unique
  request ID; validation and replay protection are required.
- Synthetic testing is permitted. The evaluation environment must not be
  repurposed as a production service.

### Decision #1 owner preference - not an approved security policy

The owner prefers that ordinary gallery access require no OTP: a guest enters
the shared six-digit gallery PIN and completes the formal gallery-entry form.
The guest may optionally choose face search and provide a selfie. The intended
experience is to return matching photographs from the current gallery. The
owner prefers not to introduce a separate OTP or additional verification
journey.

This preference does not resolve Decision #1 or approve a security policy. A
selfie-to-gallery face match does not independently establish verified
identity or prove authorization. Do not infer identity or visitor-subject
relationships from face similarity, email, mobile, visitor ID, gallery PIN, or
cookies. If the owner will not accept an additional identity-verification
method, face search remains unavailable until a safe alternative is explicitly
approved. No face-search authorization may be issued meanwhile.

### Owner-approved and owner-selected items

- **Decision #13 — OWNER APPROVED, 2026-11-30:** searcher-consent withdrawal,
  photographed-subject authorization withdrawal, and gallery-retention expiry
  have separate deletion effects. Subject deletion targets the exact gallery
  and subject authorization and preserves unrelated subjects. Searcher
  withdrawal does not delete persistent subject embeddings. Gallery expiry
  deletes gallery-scoped embeddings subject to the still-open backup/restore
  policy.
- **Decision #16 — OWNER SELECTED, 2026-12-02:** one shared six-digit PIN per
  gallery, created by the photographer and entered after QR scan. It grants
  gallery access only and is not personal identity proof. Storage, rotation,
  abuse controls, and monitoring remain undecided.
- The 2026-12-02 guest-flow selections are recorded: no OTP in gallery access;
  optional face-search consent; selfie capture only after affirmative opt-in;
  gallery-scoped results from individually authorized subjects; and tab-close
  expiry as a desired behavior, without claiming browsers can guarantee it.
  These selections do not resolve the separate face-search identity conflict,
  nor authorize biometric processing.

## Proposed recommendations - not owner approved

These are proposals only. They do not close decisions, set defaults, or
authorize implementation.

| Decision | Proposed recommendation — PROPOSED, NOT OWNER APPROVED |
|---|---|
| **#2 Subject identity** | Require individual authorization; exclude uncertain face-to-subject associations. |
| **#3 Verifier** | Make the photographer accountable for collecting and checking authorization. |
| **#4 Minors** | Exclude minors until verified guardian authorization and privacy/legal review resolve the policy conflict. |
| **#5 Consent** | Use immutable versioned notices and a minimal append-only audit history; exact text and retention remain pending. |
| **#6 Retention** | Use a gallery-specific deadline, deletion tombstones, and backup/restore reconciliation; exact duration remains pending. |
| **#7 Deletion** | Require durable idempotent deletion, bounded retries, alerts, and manual recovery; operational values remain pending. |
| **#8 Database** | Select a provider-supported PostgreSQL and pgvector version only after environment inventory. |
| **#9 Search** | Use exact gallery-filtered search as the initial accuracy baseline and benchmark alternatives. No production threshold or result policy is selected. |
| **#10 Signing** | Evaluate asymmetric signing with protected private keys and managed rotation. |
| **#11 Replay** | Use a shared durable replay store with atomic uniqueness enforcement and approved retention. |
| **#12 API** | Use narrow, versioned server-to-server contracts with strict resource scope and request limits. |
| **#14 Visitor deletion** | Separate visitor-record deletion from subject-embedding deletion; never infer relationships. |
| **#15 Session expiry** | Use server-side expiry and revocation; do not promise reliable tab-close detection. |

Decision #16 remains **OWNER SELECTED** for the six-digit gallery PIN; its
security implementation details are unresolved and are not approved by the
proposals above.

## Unresolved owner decisions

The owner register marks **#1–#12, #14, and #15's session parameters** unresolved.
Decision #16's PIN choice is selected, but its security implementation details
are still open. The options in the source register are recommendations only.

| Decision | Still to decide | Dependency / blocked work |
|---|---|---|
| **#1 Identity and no-OTP conflict** | Reconcile the historical OTP/signed-link identity design with the later no-OTP guest-flow selection. Decide whether and how face-search identity is established. | No face-search authorization or AI assertion issuance until resolved. PIN, email, mobile, visitor ID, and cookie are not identity proof. |
| **#2 Subject identity and evidence** | Define accepted evidence linking a photographed subject to detected face(s), uncertainty handling, correction, and appeal. | No subject indexing or media-to-subject association workflow. |
| **#3 Verifier responsibility** | Name the accountable role for collecting, checking, recording, and reviewing subject authorization; set evidence access and audit boundaries. | No authorization verification workflow. |
| **#4 Minors and guardian policy** | Resolve the guardian-UX preference against the approved verified-guardian requirement, with privacy/legal review, age/authority evidence, and uncertainty handling. | Minors remain excluded from indexing. |
| **#5 Consent notice and audit retention** | Approve exact notice text, version publisher/process, event fields, evidence retention, and legal-hold behavior. | No production consent collection or consent schema. |
| **#6 Gallery and backup retention** | Set deadline trigger/calculation/extension, replica and backup expiry, restore tombstone replay, and deletion-completion definition. | No production retention/deletion lifecycle or completion claim. |
| **#7 Deletion operations** | Set retry schedule/exhaustion, alerting thresholds, accountable operator, partial-failure handling, and manual recovery. | No production deletion orchestration or operational completion claim. |
| **#8 PostgreSQL/pgvector target** | Identify provider-supported versions, extension version/schema/owner, isolation boundary, and provisioning responsibility from the actual target environment. | No production AI database provisioning or migration plan can be finalized. PostgreSQL 18.4 test results are not a production target decision. |
| **#9 Similarity and search performance** | Select metric/operator and exact vs approximate index only after evidence; approve the similarity threshold, result/ambiguity behavior, latency, recall, resource, and gallery-isolation targets. | No production threshold, search index, false-match behavior, or result-performance contract. |
| **#10 Assertion signing and keys** | Select algorithm/key format, key custody, rotation/revocation/compromise process, assertion lifetime, and clock-skew policy. | No production signer or verifier configuration. |
| **#11 Replay and request IDs** | Select shared durable atomic replay state, uniqueness scope, retention/expiry margin, cleanup, and retry/idempotency semantics. | In-memory reference ledger is insufficient for production workers or restarts. |
| **#12 Internal API contracts** | Approve operation matrix, request/response/error schemas, versioning, limits, auth mapping, idempotency, and safe logging behavior. | No production face-search, indexing, or deletion endpoint. |
| **#14 Visitor deletion and subject relationship** | Decide visitor-only vs combined deletion semantics and the evidence/cardinality/revocation rules for any visitor-to-subject relationship. | No visitor-to-subject inference or deletion of a subject's vectors based on visitor identity. |
| **#15 Session safeguards** | Select server-side session/revocation model, idle/absolute expiry, logout, and re-entry behavior. | Tab-close remains a desired behavior only; no production session contract. |
| **#16 PIN security details** | Decide protected storage, validation, rotation/reissue, guessing controls, rate limiting, and monitoring. No numeric limits or mechanisms are approved. | No PIN implementation or abuse-control values. |

## Technical and security blockers with required evidence

| Blocker | Required evidence before closure |
|---|---|
| Identity, subject authorization, and minors | Written resolution of #1–#4; accepted subject evidence and face association procedure; named verifier; uncertainty/appeal path; reviewed guardian policy. Tests must prove only the specifically authorized subject/face is eligible. |
| Consent and privacy lifecycle | Approved notice/version and event schema; retention/legal-hold policy; withdrawal behavior; privacy/legal review. Ordinary gallery access remains available after face-search decline. |
| Retention and deletion recovery | Approved deadlines and backup/replica policy; durable retryable idempotent deletion state; alert/operator runbook; restore/tombstone reconciliation; outage, restart, duplicate, and cross-store race tests. |
| AI database isolation and deployment | Authorized environment inventory with exact PostgreSQL/pgvector versions; private network/TLS and backup evidence; administrator-owned extension; verified runtime and migrator grants; isolated staging privilege tests. Actual deployed roles are not verified by synthetic or disposable tests. |
| Assertion, replay, and API boundary | Approved signing/key lifecycle, lifetime/skew, replay and idempotency rules; durable cross-worker replay evidence; strict operation schemas; gallery/resource substitution tests against the actual endpoint; browser-origin rejection. |
| Gallery-scoped data integrity | Approved schema and separate implementation authorization; structural same-gallery constraints, mandatory gallery scope in keys/queries/assertions, media reauthorization, and cross-gallery negative tests. |
| Photo indexing integration | Subject eligibility evidence and media contract; per-face fail-closed production decoder/indexer design. The existing evaluation engine is single-face and is not a gallery-photo indexer. |
| Model rights and accuracy | Provenance and commercial/redistribution review for the exact SFace artifact and training data; separate explicit authorization for real-photo evaluation; identity-disjoint evaluation with false-positive/false-negative analysis and reviewed threshold criteria. |
| Performance and operations | Synthetic load, query-plan, latency, memory, concurrency, timeout and failure evidence against approved targets; monitoring/alerts, incident/key-compromise runbooks, backup/restore and deletion-reconciliation exercise. |
| Repeatable CI evidence | CI run on the exact authorized code revision, with pinned dependencies/actions and exact pass/skip/failure reasons. PostgreSQL privilege tests must run in disposable CI and later the approved staging target. |

The final blocker register states that owner approval alone is insufficient:
technical/security gates, actual environment evidence, independent review, and
implementation-specific tests remain necessary. Synthetic SQLite fencing,
in-memory replay, and disposable PostgreSQL tests do not prove production
enforcement or deployment posture.

## Dependency order and implementation gate

1. Close or explicitly defer the owner/privacy decisions above, particularly
   identity, subject evidence, minors, notice/retention, deletion semantics,
   visitor relationships, and session behavior.
2. Complete model provenance/licensing review and obtain separate authorization
   for any real-photo accuracy evaluation.
3. Inventory and approve the target AI database, network, secrets, runtime and
   migrator roles, backups, and restore process; verify these in isolated
   staging.
4. Approve assertion/key/replay parameters and exact API contracts; then prove
   gallery isolation, stale-authorization fencing, deletion ordering, and
   recovery behavior in the approved non-production environment.
5. Obtain **separate implementation authorization** before any Phase 4 Prisma
   change, biometric SQL migration, production API, or database structure.
6. Keep production activation blocked until all privacy/legal, model-rights,
   accuracy, operations, security, and deployment evidence has been reviewed
   and a separate production approval is recorded.

Until those gates close, retain `FACE_SEARCH_ENABLED=false`; do not create
biometric structures, issue production assertions, process real photos, or
activate face search. No recommendation in this report is an owner-approved
default.
