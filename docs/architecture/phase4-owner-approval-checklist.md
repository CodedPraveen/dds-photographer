# Phase 4 — Owner Approval Checklist

**Status: REVIEW CHECKLIST — NO NEW APPROVALS RECORDED**

Use this checklist to record explicit choices. Existing approved constraints remain in [phase4-owner-decisions.md](phase4-owner-decisions.md) and the [database design proposal](face-search-database-design-proposal.md). A recommendation is not approval. Until blockers are resolved, implementation remains unauthorized and minors remain excluded from indexing.

## A. Owner decisions required

- [ ] **Face-search identity model:** reconcile historical OTP/signed-link identity approval with the newer no-OTP guest flow. Decide whether face search can proceed without personal identity verification, or whether a separate approved process is required. PIN, contact information, visitor ID and cookie are not identity proof. No method is selected here.
- [ ] **Subject identity/evidence:** define how a photographed subject and each photo/face association are established; accepted evidence; uncertainty/appeal handling.
- [ ] **Verifier responsibility:** name the accountable photographer/operator role and evidence access/audit boundary.
- [ ] **Minors/guardian conflict:** obtain appropriate privacy/legal review; clarify how verified guardian authorization is obtained while honoring the later UX preference. Minors stay excluded until resolved.
- [ ] **Consent notice:** approve final optional face-search wording, purpose/data categories, version owner, immutable publication process, and withdrawal notice. Keep separate from gallery-entry consent.
- [ ] **Consent/audit retention:** choose exact evidence retention and legal-hold behavior.
- [ ] **Gallery and backup retention:** define deadline trigger/calculation/extension, replica expiry, backup expiry, restore-time tombstone replay, and deletion completion evidence.
- [ ] **Deletion operations:** choose retry exhaustion/retry schedule, alert thresholds/severity, operator responsibility, manual recovery and completion criteria.
- [ ] **Visitor deletion semantics:** define visitor/contact/access deletion without inferring subject identity or deleting subject embeddings absent a verified subject authorization. Decision #14 remains unresolved.
- [ ] **Search results:** define similarity decision/threshold, what “all matching” means, ordering and pagination; do not expose similarity values without review.
- [ ] **Guest session:** select server-side expiry/revocation and session parameters. Tab-close is desired behavior only and cannot be guaranteed by browser session cookies.
- [ ] **Shared PIN details:** choose hashing/storage, rotation/revocation, attempt controls and operational handling. The selected six-digit shared gallery PIN remains access control, not identity.
- [ ] **Guest form:** decide whether name is required; email and mobile remain required contact fields, not verified identity.
- [ ] **API behavior:** approve final request/response/error contract, accepted image forms/limits, result status and retention, and health/readiness exposure.

## B. Technical recommendations awaiting review (not owner decisions)

- [ ] Select actual target PostgreSQL/pgvector versions only after provider inventory and compatibility test.
- [ ] Confirm same-instance/schema versus stronger separate database/service boundary while preserving approved `ai_private` schema design.
- [ ] Approve administrator provisioning evidence, migrator/runtime privileges, isolation checker output, TLS/network controls, backup/restore test.
- [ ] Benchmark exact filtered search first; compare HNSW/IVFFlat only if needed, with approved recall and latency targets.
- [ ] Select similarity metric through model-compatible validation; do not infer a threshold from OpenCV defaults.
- [ ] Select supported signing algorithm, key storage/rotation/revocation and incident procedure.
- [ ] Approve assertion lifetime/clock skew, `jti` store and expiry, distributed rate limits and privacy-preserving metrics.
- [ ] Confirm queue/worker deployment and outbox/idempotency design; do not treat existing media derivative jobs as face-index jobs.
- [ ] Approve bounded CPU inference concurrency, resource limits, cancellation and model lifecycle.
- [ ] Review API implementation and cross-store deletion race protocol before any schema/API work.

## C. External/privacy/legal and production gates

- [ ] Review applicable biometric/privacy requirements and notice/consent/retention/deletion terms.
- [ ] Resolve SFace training-data provenance and commercial/redistribution rights; no production licensing approval is claimed.
- [ ] Obtain explicit production model authorization and separate production activation approval.
- [ ] Authorize any real-photo accuracy validation and identify permitted fixtures/consents; synthetic tests do not establish recognition accuracy.
- [ ] Complete false-match/false-rejection evaluation and privacy/security threat review.
- [ ] Verify actual deployment configuration has `FACE_SEARCH_ENABLED=false` until all independent production gates are approved.

## Approval record template

For each checked item record: decision number; exact owner wording; approver; date; evidence/review link; affected design sections; implementation dependency; whether approval is design-only or implementation authorization. Do not mark the overall phase ready from partial approvals. Implementation authorization must be a separate explicit record.
