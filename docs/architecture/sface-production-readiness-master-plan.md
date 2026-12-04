# SFace Production Readiness Master Plan

**Status:** BLOCKED / NOT READY  
**Scope:** Phase 4 and Phase 5 closure planning only; no production biometric implementation is authorized.  
**Branch:** `SFace-inte`  
**Feature flag:** `FACE_SEARCH_ENABLED=false`  
**Last reviewed:** 2026-12-02

> This is the authoritative closure plan for the current SFace readiness state. It consolidates the Phase 4 owner register, blocker register, security verification, readiness audit, scorecard, and Phase 5 handoff. It does not change owner decisions, create approval, authorize production processing, or supersede the owner decision register.

## 1. Executive summary

The repository contains an approved logical design and synthetic security-reference foundations, but not a production face-search implementation. The current production application exposes no face-search endpoint, the Prisma schema has no biometric models, and no production AI database structures or migrations have been authorized. Ordinary gallery access remains separate from optional future face search.

The project is **BLOCKED / NOT READY**. The principal blockers are unresolved identity and subject-authorization policy, privacy/legal review, retention and deletion operations, production database and network evidence, API/key-management decisions, model provenance/licensing, and authorized accuracy validation. Passing local reference tests cannot close those gates.

The latest recorded verification evidence is:

- PostgreSQL privilege/isolation suite: **28 passed** in disposable PostgreSQL 18.4 infrastructure.
- Focused synthetic security-reference suite: **32 passed**.
- Full AI-service suite recorded by the readiness documents: **266 passed, 4 skipped, 1 warning**.
- Python compilation and `git diff --check`: passed.

A later local run in the working environment reported **237 passed, 33 skipped, 1 warning** because conditional infrastructure-dependent tests were skipped. These results are not contradictory measurements of the same test selection; the exact command, environment, and skip reasons must be captured in CI before using a single canonical release-evidence count.

The current local CI-aligned evaluation check reported **179 passed, 4 skipped, 1 warning**, with skip reasons printed by pytest; model manifest/checksum verification passed. Python compilation, ESLint, and `git diff --check` passed. The local Windows Next.js production build failed before application compilation because Turbopack could not create a junction for `node_modules/argon2` (`Access is denied`). The latest remote PR head is `48219c4`; GitHub shows only the Vercel Preview Comments check succeeded, and no GitHub Actions CI run for the revised workflow exists.

## 2. Phase status

| Phase | Status | Basis | Closure condition |
|---|---|---|---|
| Phase 4 — design, security, and implementation readiness | **BLOCKED / NOT READY** | Owner decisions #1–#12 and #14 remain unresolved; #13 is approved; #16 PIN selection is recorded; technical and production gates remain incomplete. | Owner register is resolved or explicitly deferred with approved risk treatment; required security, privacy, infrastructure, model, and validation evidence is reviewed; implementation authorization is separately recorded. |
| Phase 5 — testing, security, and deployment readiness | **BLOCKED / NOT READY** | Synthetic/reference evidence exists, but no production deployment evidence, authorized accuracy evaluation, provisioned target database, operational runbooks, or production approval exists. | All applicable gates in this plan have evidence, independent review, owner/privacy approval, and a recorded release decision. |

## 3. Consolidated blocker register

The following register is authoritative for closure planning. “Responsible role” identifies who must provide or approve evidence; it does not assign an owner decision without explicit approval.

| ID | Class | Current status | Why it blocks readiness | Required evidence | Responsible approval/role | Dependencies | Exact closure criteria |
|---|---|---|---|---|---|---|---|
| B-01 | Owner decision | **Open** — face-search identity model conflicts with no-OTP gallery access. | PIN, contact fields, visitor ID, cookie, and gallery access are not identity proof; issuing face-search assertions without an approved identity boundary risks unauthorized biometric processing. | Written decision reconciling the prior OTP/signed-link record with the no-OTP guest flow; approved identity/authorization claims and revocation behavior. | Owner, with privacy/security review. | B-02, B-03, B-10. | Decision register updated with exact wording, approver/date, evidence link, and implementation authorization boundary; no implicit default. |
| B-02 | Owner decision | **Open** — photographed-subject identity, evidence, association, and uncertainty handling are undefined. | Only individually authorized subjects may be indexed; uncertain associations must be excluded. | Approved evidence standard, subject reference model, manual-review/appeal path, and correction/withdrawal rules. | Owner and accountable photographer/operator role. | B-03, B-04, B-05. | Every indexed face can be traced to approved subject evidence and a gallery-scoped authorization; uncertain/minor faces are rejected. |
| B-03 | Owner decision / privacy/legal approval | **Open** — verifier responsibility and minor/guardian policy unresolved. | Unclear accountability or unrestricted minor indexing could create unauthorized biometric processing. | Named verifier role, access/audit boundary, guardian identity/authority policy, age uncertainty handling, and privacy/legal review. | Owner, privacy/legal reviewer, photographer/operator. | B-02, B-04. | Written policy approved; verifier access tested; minors remain excluded until policy is approved and implemented. |
| B-04 | Privacy/legal approval | **Open** — consent notice, versioning, audit retention, and legal holds unresolved. | Consent must be specific, affirmative, optional, and evidenced without retaining unnecessary sensitive data. | Final notice text, immutable version/publication process, event schema, retention/deletion/legal-hold policy. | Privacy/legal reviewer and owner. | B-01, B-05. | Approved notice/version is immutable; consent events prove purpose/version/time/scope; retention and legal-hold tests pass. |
| B-05 | Owner decision / privacy/legal approval | **Open** — gallery, replica, backup, restore, and extension retention rules unresolved. | Live deletion alone cannot prove biometric deletion if backups or restores can resurrect data. | Deadline trigger/calculation, extension rules, replica/backup lifecycle, restore tombstone replay, completion evidence. | Owner, privacy/legal reviewer, operations role. | B-07, B-08. | Approved policy exists; restore test replays deletion state; no affected search resumes before reconciliation. |
| B-06 | Security implementation | **Open** — deletion retry, alerting, partial failure, and operator procedures incomplete. | Pending/failed deletion must fail closed and remain durable, retryable, and idempotent. | State machine, retry/backoff and alert values, dead-letter/manual recovery, cross-store reconciliation and outage tests. | Security lead and operations owner. | B-05, B-08, B-10. | Duplicate/retry/crash/partial-failure tests pass; affected search remains blocked; completion is reported only after all required stores reconcile. |
| B-07 | Owner decision / infrastructure provisioning | **Open** — target PostgreSQL/pgvector versions and isolation boundary are unverified. | PostgreSQL 18.4 is test evidence, not an approved production target; runtime privilege posture is unknown. | Provider inventory, exact versions, extension owner/schema/version, database boundary, TLS/network evidence, backup topology, role grants. | Authorized database administrator and owner/security reviewer. | B-08, B-09. | Target is provisioned in isolated non-production first; compatibility, grants, isolation, backup/restore, and rollback evidence are signed off. |
| B-08 | Infrastructure provisioning | **Open** — production database, network, secrets, backups, and worker environment are not provisioned or evidenced. | A secure design cannot be deployed without least privilege, private connectivity, key custody, recovery, and resource limits. | Environment inventory, private network/TLS controls, secret-store/key records, runtime/migrator grants, worker limits, backup/restore report. | Infrastructure/platform owner and security reviewer. | B-07, B-09, B-12. | Disposable/staging evidence demonstrates controls; production topology is approved; no browser-to-AI/database path exists. |
| B-09 | Security implementation | **Open** — signing algorithm, key lifecycle, assertion lifetime, replay store, and API contracts unresolved. | Resource-bound server assertions are the authorization boundary; weak or ambiguous claims enable replay/confused-deputy access. | Approved algorithm/key format, storage/rotation/revocation runbook, lifetime/clock skew, atomic replay evidence, strict request/response schemas and limits. | Security lead, owner, and API reviewer. | B-01, B-07, B-10. | Cross-worker/restart replay tests pass; forged resource/identity/audience/operation claims fail; browser-origin calls fail; contracts are approved. |
| B-10 | Owner decision / security implementation | **Open** — visitor deletion semantics, search threshold/result behavior, session revocation, and PIN controls unresolved. | Incorrect semantics can delete the wrong vectors, expose false matches, or leave gallery access and guessing abuse uncontrolled. | Decisions for visitor-vs-subject deletion, threshold/result policy, server-side session lifetime/revocation, PIN storage/rotation/attempt controls. | Owner, security lead, privacy/legal reviewer. | B-01, B-04, B-05, B-09. | Decision register records exact choices; isolated tests cover no-link, multi-link, threshold-edge, session revocation, and PIN abuse cases. |
| B-11 | Model provenance/licensing | **Open** — model and training-data provenance/licensing are not production-approved. | Evaluation artifacts cannot be used commercially or in production without provenance, rights, and model authorization evidence. | Model/version manifest, source and training-data provenance, license/redistribution review, integrity hashes, production authorization. | Model owner, legal/licensing reviewer, owner. | B-12, B-13. | Provenance and rights are documented and approved; artifact is reproducible/integrity-checked; no unapproved model is deployed. |
| B-12 | Testing and validation | **Open** — no authorized real-photo accuracy evaluation or approved FAR/FRR/threshold exists. | Synthetic fixtures establish control behavior, not recognition quality, subgroup performance, or safe operational thresholds. | Explicitly authorized dataset, identity-disjoint protocol, FAR/FRR/precision/recall with confidence intervals, subgroup/quality analysis, false-match review, owner-approved threshold/result behavior. | Owner, privacy/legal reviewer, independent evaluation reviewer. | B-02, B-03, B-04, B-11. | Authorized evaluation report is reproducible, independently reviewed, and meets explicitly approved acceptance criteria; otherwise feature remains disabled. |
| B-13 | Testing and validation | **Open** — performance, concurrency, resource, and failure behavior lack target evidence. | Without p50/p95, throughput, memory, timeout, connection, and failure targets, safe capacity and abuse limits cannot be established. | Synthetic load/latency/memory report, query plans, timeout/concurrency limits, worker crash/retry tests, graceful shutdown and cleanup evidence. | Engineering and operations owners, security reviewer. | B-07, B-08, B-11. | Approved targets are met in disposable/staging infrastructure with margin; failure paths fail closed and clean up resources. |
| B-14 | Deployment and operations | **Open** — monitoring, alerting, incident response, restore, deletion recovery, and operator training are incomplete. | Production approval requires detection and recovery of replay abuse, deletion failure, outages, key compromise, and privacy incidents. | Dashboards/alerts, redacted log review, incident and key-compromise runbooks, restore/deletion reconciliation exercise, on-call ownership and training. | Operations owner, security/privacy reviewers. | B-05, B-06, B-08, B-13. | Operational exercises complete with recorded results; alerts page the named role; logs contain no images, embeddings, landmarks, contact fields, or identity proofs. |
| B-15 | Testing and validation | **Partially implemented** — `.github/workflows/ci.yml` defines the non-deploying CI checks, but it is uncommitted locally and absent from the latest remote PR head; no Actions run exists for it. | Local runs alone do not provide repeatable, reviewable evidence across Python, PostgreSQL privilege, lint, compile, evaluation, and diff checks. | Commit/push by an authorized owner, successful workflow run on the revised workflow, pinned dependency/action evidence, disposable PostgreSQL service result, exact pass/skip/fail counts and reasons, no secrets/production access. | Engineering owner and security reviewer. | B-07, B-13. | The authorized owner commits and pushes the workflow; GitHub Actions runs on that exact SHA; evaluation tests and model manifest verification pass; all required jobs pass or have explicit, reviewed skips; no deployment job exists. |

## 4. Owner approval register

The owner register remains authoritative. The following items must be answered or explicitly deferred; recommendations are not approvals.

| Decision area | Current status | Exact approval required |
|---|---|---|
| Face-search identity and no-OTP conflict | Open | Whether a separate identity/authorization step is required and what evidence is permitted. |
| Subject identity/evidence and verifier | Open | Accepted evidence, subject-face association, verifier role, uncertainty and appeal handling. |
| Minors/guardian authorization | Open; minors excluded | Privacy/legal-reviewed guardian policy, evidence, verifier, and UX boundary. |
| Consent notice and audit retention | Open | Final wording, version owner, event fields, retention, and legal holds. |
| Gallery/backup retention | Open | Deadline, extensions, replica/backup expiry, restore reconciliation, completion definition. |
| Deletion operations | Open | Retry/alert schedule, operator, terminal failure, manual recovery, and evidence. |
| Visitor deletion | Open | Face-search-only vs ordinary visitor deletion and any verified visitor-subject relationship semantics. |
| Search behavior | Open | Similarity metric/threshold, result ordering/pagination, ambiguity/no-match handling, and disclosure. |
| Session safeguards | Desired tab-close behavior selected; parameters open | Server-side lifetime, revocation, logout, and re-entry behavior. |
| Shared gallery PIN | Six-digit PIN selected; technical controls open | Protected storage, rotation/reissue, attempt limiting, throttling, monitoring. |
| API contracts | Open | Operations, schemas, limits, errors, versioning, authorization mapping, and logging. |
| Production activation | Not authorized | Separate explicit activation approval after every gate in this plan is closed. |

## 5. Work that can proceed independently

These tasks do not require production biometric authorization and may proceed with synthetic data only:

- Normalize documentation and maintain this blocker register.
- Add safe CI checks for Python compilation, synthetic unit/security tests, lint, and `git diff --check`.
- Run PostgreSQL privilege/isolation tests against a disposable pinned PostgreSQL + pgvector-compatible environment; do not infer production support from it.
- Add negative tests for assertion claims, replay, request fields, gallery scope, pending deletion, lease fencing, SQL parameterization, path traversal, unsafe media input, and log redaction.
- Produce synthetic performance harnesses and query-plan fixtures without customer data or production endpoints.
- Prepare deployment, restore, incident-response, secret-rotation, and deletion-reconciliation runbooks as proposals.
- Inventory the evaluation model artifacts and document missing provenance/licensing evidence without authorizing the model.

## 6. Work that must wait for owner/privacy approval

Do not implement or expose any of the following until the relevant decision and evidence are recorded:

- Face-search identity authorization or assertion issuance.
- Subject authorization records or indexing workflow.
- Minor/guardian handling.
- Production consent collection, selfie processing, or persistent embeddings.
- Visitor-to-subject mapping or visitor deletion that affects embeddings.
- Search threshold/result policy or false-match user handling.
- Production biometric schemas, migrations, endpoints, queues, workers, or deployment.
- Production model selection, authorized real-photo evaluation, or activation.

## 7. Dependency-ordered implementation roadmap

1. **Governance freeze and evidence inventory:** preserve `FACE_SEARCH_ENABLED=false`; update this register and decision records; assign evidence owners; do not create biometric production structures.
2. **Owner/privacy closure:** resolve B-01–B-05 and B-10, including identity, subject evidence, minors, notice, retention, deletion semantics, session safeguards, PIN controls, and search behavior.
3. **Model/legal gate:** close B-11 before any authorized accuracy work; record model and dataset permissions.
4. **Disposable infrastructure proof:** close B-07 and B-08 in non-production; document exact PostgreSQL/pgvector versions, roles, network/TLS, secrets, backups, and restore behavior.
5. **Security contract proof:** close B-06 and B-09 using synthetic fixtures; prove fail-closed deletion, replay resistance, resource binding, browser isolation, idempotency, and redacted errors/logs.
6. **CI establishment:** close B-15 with the repository workflow using pinned dependencies/actions and disposable PostgreSQL; obtain a successful GitHub Actions run and artifact exact counts, versions, and skip reasons.
7. **Synthetic performance/reliability:** close B-13 using approved targets and no real biometric data; include concurrency, timeouts, memory, worker failure, query plans, and cleanup.
8. **Authorized accuracy validation:** close B-12 only after explicit dataset authorization, provenance, privacy review, and approved protocol; publish limitations and confidence intervals.
9. **Operations readiness:** close B-14 with monitoring, alert ownership, incident/key compromise, restore, deletion reconciliation, and operator exercises.
10. **Separate implementation authorization:** only after all dependencies are closed may production implementation be proposed for review. Production activation remains a separate approval and the flag stays false until then.

## 8. Infrastructure evidence checklist

### Database and migrations

- [ ] Target PostgreSQL provider, version, patch level, and support statement recorded.
- [ ] pgvector version, extension schema/owner, operator compatibility, and provisioning evidence recorded.
- [ ] Main Prisma database and AI `ai_private` ownership boundary documented and tested.
- [ ] Runtime role cannot create extensions, alter schemas, read outside approved scope, or write application tables.
- [ ] Migrator role is separately controlled, audited, and tested; no production migration run in this closure plan.
- [ ] Migration dry-run, checksum, rollback, and restore evidence exists in disposable/staging infrastructure.
- [ ] Gallery/subject/media composite scopes and deletion state are enforced by database constraints and application checks after authorization.

### Network, secrets, and runtime

- [ ] Browser has no route to internal AI operations or AI database.
- [ ] Next.js is the authorization gateway; AI service accepts authenticated server-to-server requests only.
- [ ] Private network/TLS controls, egress restrictions, firewall/security groups, and service identity are evidenced.
- [ ] Signing keys, database credentials, and provider credentials are held in an approved secret manager; rotation and revocation are tested.
- [ ] Runtime CPU, memory, request body, image, timeout, concurrency, connection-pool, and worker limits are explicit.
- [ ] Logs and traces are reviewed for absence of images, embeddings, landmarks, contact fields, identity proofs, and raw tokens.

### Backup, restore, and operations

- [ ] Backup/replica retention and deletion policy is approved.
- [ ] Restore replays deletion tombstones before affected search can resume.
- [ ] Cross-store partial failure and retry/reconciliation are exercised and idempotent.
- [ ] Metrics and alerts cover availability, latency, errors, replay rejection, queue/deletion backlog, failed deletion, resource exhaustion, and disabled-feature state.
- [ ] Incident, key compromise, privacy request, deletion failure, restore, and rollback runbooks have named owners and exercises.

## 9. Model and accuracy validation plan

No accuracy result is claimed by this plan. Before evaluation, obtain explicit authorization for the dataset and confirm model/training-data provenance and licensing. The protocol must:

1. Record model artifact hash, version, runtime/library versions, detector/embedding configuration, and preprocessing.
2. Use identity-disjoint calibration and evaluation splits; retain a separate test set; document demographic/quality coverage and exclusions.
3. Define genuine and impostor comparisons, gallery-filtered search cases, multi-face cases, low-quality/pose/lighting cases, no-face and ambiguous cases.
4. Sweep candidate thresholds and report FAR, FRR, precision, recall, confidence intervals, false-match examples through controlled review, latency, throughput, memory, and concurrent behavior.
5. Exclude minors and any unauthorized or uncertain subject association. Do not use customer photographs unless separately and explicitly authorized.
6. Obtain independent review and owner approval for operational threshold, result wording, no-match/ambiguous behavior, correction path, and acceptable risk.

Closure requires a reproducible report, authorized data record, provenance/licensing evidence, approved acceptance criteria, and documented limitations. Synthetic fixtures may validate control flow and isolation but cannot close the accuracy gate.

## 10. CI and testing plan

Introduce CI as a non-deploying pull-request workflow with no production credentials, no production network access, and no biometric activation. Recommended jobs:

1. **Python static job:** pinned Python version, dependency install from lock/pinned requirements, compileall, focused pytest, full pytest, and artifacted JUnit/summary output.
2. **Disposable PostgreSQL privilege job:** start a pinned PostgreSQL service/container with a disposable volume; provision only test roles and schemas through test setup; run the isolation/privilege suite; destroy the service and volume after the job. Never point it at shared or production databases.
3. **Node quality job:** install from the lockfile, run ESLint and any existing tests/build checks that do not deploy or contact production services.
4. **Diff/documentation job:** run `git diff --check` and validate required readiness documents contain the disabled feature state and current evidence links.
5. **Dependency/security job:** use only already-approved, reproducible tooling; report advisories for review without auto-upgrading or weakening gates.

The implemented `.github/workflows/ci.yml` reports Node.js/npm and Python/pip versions, runs website lint/build, installs AI dependencies and hash-locked evaluation dependencies, runs AI-service tests against disposable PostgreSQL, runs evaluation tests with synthetic fixtures, compiles Python, verifies the evaluation manifest, and runs `git diff --check`. Pytest `-rs` output reports skipped tests and reasons; skipped tests are not treated as passed. The PostgreSQL service is `postgres:18.4` and is not connected to production.

The CI report must include exact commands, dependency/runtime versions, test selection, pass/skip/fail counts, warning text, PostgreSQL version, model-manifest verification status, and whether any test was conditionally skipped. A green CI run is evidence for the tested fixtures and environment only; it is not production approval. The workflow has not been claimed successful: the latest PR head is `48219c4`, GitHub reports only Vercel Preview Comments as succeeded, and no GitHub Actions run for the revised workflow is present. Triggering the required run needs an authorized commit and push.

## 11. Production deployment gates

Production deployment is prohibited until all of the following are complete and separately approved:

- Owner and privacy/legal decisions in B-01–B-05 and B-10 are closed.
- Security implementation evidence in B-06 and B-09 passes adversarial and failure-path tests.
- Database/infrastructure evidence in B-07 and B-08 is signed off for the actual target.
- Model provenance/licensing in B-11 is approved.
- Accuracy and performance validation in B-12 and B-13 meets approved criteria.
- Monitoring, backups, restore, deletion reconciliation, incident response, and operator training in B-14 are exercised.
- CI evidence in B-15 is repeatable and contains no unexplained failures/skips.
- A separate implementation authorization and later production activation approval are recorded.
- `FACE_SEARCH_ENABLED=false` remains the enforced default until the final activation decision; no schema deployment or service restart may activate search implicitly.

## 12. Exact completion criteria

### Phase 4 closure

Phase 4 may be called **READY FOR SEPARATELY AUTHORIZED IMPLEMENTATION** only when:

- The owner register has explicit decisions or explicit deferrals with accepted risk for every dependency.
- Privacy/legal review covers biometric purpose, consent, identity, subject/guardian authorization, retention, deletion, and rights.
- The target database, roles, API/key boundary, deletion model, and operational evidence are reviewed.
- Security, isolation, deletion, replay, and resource-binding tests pass in the approved disposable/staging environment.
- A separate written implementation authorization exists.

Until then, Phase 4 is **BLOCKED / NOT READY**.

### Phase 5 closure

Phase 5 may be called **READY FOR PRODUCTION REVIEW** only when:

- CI is repeatable and all required suites have exact, explainable results.
- Infrastructure, security, model, accuracy, performance, privacy, deployment, monitoring, backup/restore, and incident-response gates are evidenced and reviewed.
- No customer biometric data was used without explicit authorization.
- No unresolved owner decision is hidden behind a recommendation or test result.
- Production activation remains separately approved and the feature remains disabled until that approval.

Until then, Phase 5 is **BLOCKED / NOT READY**.

## 13. Current repository and safety state

- `FACE_SEARCH_ENABLED=false` remains required.
- No production biometric schemas, migrations, endpoints, embeddings, deployments, or production database access are authorized by this plan.
- PR #17 remains open and unmerged.
- Existing homepage edits, security-reference edits, documentation changes, and untracked files are preserved.
- This plan does not commit, push, switch branches, stage files, or modify production infrastructure.
