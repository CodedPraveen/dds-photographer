# Phase 4 — Independent Architecture Audit

**Audit date:** 2026-12-02
**Branch observed:** `SFace-inte`
**Status:** Independent read-only audit; Phase 4 implementation remains unauthorized.

This audit reviewed the current Phase 1–4 design documents, application and AI-service source, Prisma schema, migration runner/directory, isolation checker/tests, model adapters/manifests/compliance records, and existing photo-storage/queue foundations. No database connection, test execution, migration, image inference, real-photo processing, feature-flag change, or PR action was performed. The working tree already contained website changes and documentation modifications before this audit; those were preserved.

## Executive assessment

**The production application currently has no face-processing or face-search path.** The embedding-producing engine and HTTP API live under `ai-service/evaluation/`, are explicitly isolated and evaluation-only, and have no Prisma or AI database persistence. There is no current production biometric exposure path to exploit in the checked-in code.

**Phase 4 is not safe to implement merely by approving the remaining owner decisions.** The current documents provide a sound high-level boundary, but additional implementation-level security controls must be specified and verified: resource-bound assertions, runtime ownership/DDL confinement inside `ai_private`, cross-database deletion fencing against in-flight index jobs, composite gallery-scope constraints, and end-to-end authorization tests. None is evidence of present production face-search operation; all are release blockers for future implementation.

## Repository/document consistency

- `face-search-database-design-proposal.md` is labeled design approved / implementation unauthorized. `phase4-owner-decisions.md` preserves decisions #13 and #16 and lists #1–#12, #14, and operational/session parameters as unresolved. These are consistent with the integration design and scorecard.
- The 2026-12-02 owner-selected PIN, optional separate face-search consent, opt-in selfie step, gallery-scoped results, and desired tab-close behavior are not implemented. Code still uses signed gallery links and a persistent 12-hour visitor cookie. It has no PIN/QR implementation or face-search UI.
- The current gallery-entry form requires its own consent to store visitor contact details. `GalleryVisitor.consent` therefore remains gallery-entry consent; it is not evidence of face-search consent. Current code does not collect a face-search consent.
- Historical text in `phase4-readiness-audit.md` §5 still describes the outside-schema `SELECT` check as a proposed fix. Later 2026-12-02 addenda record that the fix is committed. Read §5 as historical, not current checker status; a future documentation cleanup should add an explicit superseded marker without rewriting historical findings.
- `ai-service/PHASE3_REPORT.md` records 161 tests for its Phase 3 run; the later `PHASE1_3_SECURITY_REMEDIATION_REPORT.md` records 183 tests for a later remediation run. These are dated/run-specific counts, not interchangeable current CI status. No CI run was checked in this audit.
- AI migration directory contains only `README.md`; the migration runner and isolation code exist, but no face-search SQL migration or face-search table exists.

## Findings

Severity labels here describe future implementation risk, not a claim that a production biometric vulnerability is presently reachable.

### A-01 — No production face workflow; evaluation service is not a production integration

- **Severity:** P1 implementation blocker; no current production face-search exposure identified.
- **Evidence:** `ai-service/app/main.py` includes root and health router only; production source has no face route, embedding store, Prisma models, or SFace job. `ai-service/evaluation/engine.py:50-112` returns in-memory results and requires `authorized_non_production`; `ai-service/PHASE3_REPORT.md` explicitly limits its API to an isolated evaluation container.
- **Scenario / impact:** Reusing the loopback evaluation endpoint or treating its caller-supplied evaluation assertion as gallery consent would bypass production identity, subject eligibility, and gallery authorization. That would be a new design defect; the current source does not expose this workflow.
- **Recommended fix:** Build a separate production boundary only after implementation authorization. Do not attach evaluation routes to the app or reuse evaluation authorization. Make Next.js the authorization gateway and the AI service private, with the owner-approved assertions plus resource binding and AI DB isolation.
- **Required tests:** Assert production app has no evaluation routes; reject browser-originated/internal unauthenticated requests; verify no persistence in evaluation and no accidental production mount; test readiness and disabled feature behavior.
- **Owner approval:** Separate implementation and production activation authorization required. Identity and subject authorization decisions remain blocking.

### A-02 — Subject-to-face/photo authorization is a design prerequisite, not enforced code

- **Severity:** P1 implementation blocker.
- **Evidence:** `prisma/schema.prisma:95-145` has Gallery, GalleryMedia and GalleryVisitor only for these relationships; no face authorization/evidence or media-to-subject eligibility models exist. `ai-service/evaluation/engine.py` enforces one face per selfie-like evaluation input, not subject indexing permission. The integration architecture itself says a gallery-level subject grant is insufficient without a per-media association.
- **Scenario / impact:** A future photo indexer that embeds every YuNet detection, or treats photographer upload/selfie consent as authorization, would index unknown people and people in group photos without their individual authorization. No current production indexer does this.
- **Recommended fix:** Require a verified subject authorization and an explicit gallery-scoped media/face eligibility decision before embedding. Keep uncertain detections unindexed. Do not infer the subject from a visitor, email, mobile, PIN, cookie, surname or face similarity.
- **Required tests:** Unknown/unauthorized face excluded; one subject authorization cannot authorize another face; group-photo subject withdrawal removes only the exact authorization's embedding; stale/pending eligibility denies indexing; operator/evidence access and audit tests.
- **Owner approval:** Subject identity/evidence, verifier, association method and withdrawal procedure require owner/privacy review. Minors remain excluded until guardian-policy conflict is resolved.

### A-03 — Minor exclusion is not currently executable as a gate

- **Severity:** P1 implementation blocker; no current indexing path to exploit.
- **Evidence:** No production face schema, API or worker currently records age/guardian eligibility. Owner records require verified guardian authorization for minors but also record a conflicting preference against guardian-specific consent UX; the register leaves this unresolved and excludes minors.
- **Scenario / impact:** A future index job with no reliable age/guardian state could process a minor as an ordinary authorized adult or incorrectly assume a photographer/guest is their guardian.
- **Recommended fix:** Fail closed for unknown age/authority and exclude minors until the owner-approved, reviewed guardian procedure has evidence, verifier, revocation and withdrawal semantics. Do not add face-based age inference as an authorization mechanism.
- **Required tests:** Unknown age, minor, unverified guardian, revoked guardian authority and missing evidence all produce no embedding; adult flow cannot override these states.
- **Owner approval:** Yes; explicit resolution and appropriate privacy/legal review required.

### A-04 — Existing media processing is not a face-indexing authorization pipeline

- **Severity:** P1 integration blocker.
- **Evidence:** `src/lib/queue/photo-processing.mjs` and `src/lib/queue/photo-worker.mjs` provide queue/worker foundations. `docs/architecture/storage-and-processing.md` labels R2 selected/not integrated, queue foundation implemented but jobs/worker deployment planned/unverified, and Phase 6 face processing excluded. `prisma/schema.prisma:299-314` `ProcessingJob` is keyed to `MediaVersion` and derivatives. No face-index operation or authorization edge exists.
- **Scenario / impact:** Reusing a derivative job as an index job can couple indexing to photo publication without consent/subject eligibility, duplicate work on retries, or send raw photos/biometric payloads through an unsuitable queue. Current photo jobs do not do face processing.
- **Recommended fix:** Create a separately authorized durable face-index operation/outbox. Queue only opaque operation IDs; worker fetches a private media object after current gallery, subject, consent and deletion checks. Verify storage-provider and worker deployment before integration.
- **Required tests:** Idempotent duplicate/retry, queue payload inspection, private object access, wrong-gallery media denial, stale eligibility cancellation, and no indexing from derivative completion alone.
- **Owner approval:** Implementation authorization and subject/consent policy approval required; provider and worker capability require environment evidence.

### A-05 — Assertion claims do not yet bind every resource in proposed AI requests

- **Severity:** P1 security design blocker.
- **Evidence:** Approved claims documented in `face-search-database-design-proposal.md` §15 include issuer, audience, gallery, visitor, consent, verified identity reference, operation, times and unique request ID. `phase4-api-contracts.md` proposes request-body `media_id`, `subject_authorization_id`, `eligibility_id` and operation IDs, but the approved claim list does not bind those target identifiers or a payload digest. AI database is separate and cannot enforce Prisma foreign keys.
- **Scenario / impact:** If an internal caller can alter a request body while retaining a valid but broadly scoped assertion, the AI service may become a confused deputy and operate on a different object within the asserted gallery. Network privacy reduces exposure but does not replace resource binding or service-side authorization.
- **Recommended fix:** Bind operation and exact target IDs (or a canonical request digest) into the signed assertion, validate audience/issuer/operation and current state, and enforce gallery scope in every AI query. Prefer AI-side lookup of a short-lived operation record or a verifiable authorization snapshot over trusting unsigned body IDs.
- **Required tests:** Modify gallery/media/subject/eligibility/operation IDs after signing; cross-gallery substitution; stale consent/authorization; wrong operation; replay; and expired assertions must all fail before inference or writes.
- **Owner approval:** Security review and final contract approval required; exact claim additions may require updating approved design record before implementation.

### A-06 — Cross-store deletion and index-write race is unresolved

- **Severity:** P1 privacy/security blocker.
- **Evidence:** The main Prisma database owns authorization/deletion; embeddings live in a separate `ai_private` schema with no cross-database FK or transaction. Integration architecture §4.3 explicitly identifies that the current logical design does not define an AI-side scope block/concurrency protocol. The proposed blueprint has a deletion-block sketch but no generation/fencing token or atomic index-vs-delete protocol.
- **Scenario / impact:** Worker reads active authorization, starts inference, withdrawal commits and deletes existing embeddings, then the in-flight worker inserts an embedding after deletion. Retrying a delete before the late insert does not prevent re-creation. Search may also race a withdrawal.
- **Recommended fix:** Use a transactional main-DB outbox plus an AI-side exact-scope block/fence. Index write must atomically validate current scope generation and absence of a block in the same AI transaction as insertion; withdrawal installs block before acknowledging, then cancels/invalidates in-flight operations and deletes. Keep blocked until reconciliation proves no late write; clear only under a separately authorized generation. Make every operation idempotent.
- **Required tests:** Deterministic barriers for withdraw-before-read, withdraw-during-inference, withdraw-between-check-and-insert, deletion retry, worker crash, duplicate job, concurrent search, media/gallery deletion, and restore of stale backup. Assert no re-created searchable vector.
- **Owner approval:** Owner has approved immediate blocking and exact deletion scopes. Exact concurrency protocol and completion evidence require security/operations review; retention/backup values still require owner decisions.

### A-07 — Proposed gallery-scope constraints and query enforcement are not implemented

- **Severity:** P1 implementation blocker.
- **Evidence:** `prisma/schema.prisma:109-145` uses independent single-column IDs/FKs; no composite `(galleryId,id)` unique parent keys or face-child relations exist. The AI schema is empty. Proposed `phase4-proposed-database-blueprint.md` marks constraints as conceptual; there is no production API/query to inspect.
- **Scenario / impact:** Future child rows could combine a media ID from gallery A with authorization or visitor from gallery B if each foreign key is validated independently. Missing `gallery_id` predicates in AI reads/deletes can leak matches or delete another gallery's records.
- **Recommended fix:** Add reviewed composite same-gallery foreign keys in Prisma where records share a database. In AI DB, require `gallery_id` in primary/unique keys and every search, insert, delete, block and job scope; bind IDs in assertions; reauthorize each media ID through existing private route.
- **Required tests:** Cross-gallery FK insert rejection; query fuzzing with foreign IDs; AI search/delete/index isolation; attempt to use valid IDs from different galleries; result media route rejects media outside resolved gallery.
- **Owner approval:** Physical schema and API implementation need separate authorization. Security review of exact constraints required.

### A-08 — Current proposed blueprint does not yet supply a complete deletion/recovery protocol

- **Severity:** P1 implementation blocker.
- **Evidence:** Owner records approve broad deletion scopes and backup reconciliation, but exact retries, alerting, operator, retention, restore handling and completion proof are unresolved. `ai-service/migrations/` currently contains only README; no tombstone or deletion table exists. Photo `MediaTrash` is for object/media lifecycle and is not face-embedding deletion.
- **Scenario / impact:** A partial Prisma/AI DB outage or restored backup may leave or resurrect embeddings while the app marks deletion complete or permits search.
- **Recommended fix:** Define durable deletion outbox, stable idempotency key, monotonic scope block, retries and terminal failure status, operator alert and reconciliation ledger. Restore procedure must replay authoritative deletion tombstones before AI readiness/search is enabled.
- **Required tests:** AI DB unavailable, main DB unavailable, retry exhaustion, process crash at each state transition, backup restore with stale rows, and completion only after all required stores/replicas meet the approved policy.
- **Owner approval:** Operational parameters and exact retention/completion evidence require owner/operations approval.

### A-09 — Current gallery retrieval is scoped, but it is not a future AI authorization check

- **Severity:** P2 integration safeguard.
- **Evidence:** `src/app/gallery/[token]/media/[mediaId]/route.js:69-95` resolves the gallery token, finds the requested media in `gallery.media`, returns generic 404 for nonmembers, and checks the visitor cookie for non-cover media. `src/features/private-gallery/server/gallery-access.js:99-125` binds cookie token to gallery and visitor record. This is a good existing control.
- **Scenario / impact:** If a future search endpoint returns an AI media ID directly or bypasses this route/storage authorization, an AI result could expose a deleted, moved or foreign-gallery photo based on stale embeddings.
- **Recommended fix:** Return media IDs only from AI; re-check current gallery, visitor, media publication/deletion and token state in Next.js, then use the existing scoped media delivery path. Do not let AI return object keys or public URLs.
- **Required tests:** Stale result after media/gallery deletion, foreign media ID, revoked gallery token, expired visitor cookie, cover/non-cover authorization, and storage object failure.
- **Owner approval:** No new product decision if preserving approved gallery access; endpoint contract and implementation still need separate authorization.

### A-10 — Evaluation engine's single-face contract cannot index gallery photos

- **Severity:** P1 integration blocker.
- **Evidence:** `ai-service/evaluation/engine.py:91-109` returns `multiple_faces` and no embedding whenever YuNet finds more than one face. `PHASE2_REPORT.md` explicitly defines exactly one face for a selfie embedding. Gallery media can contain multiple individually authorized subjects.
- **Scenario / impact:** Reusing the selfie engine either rejects every group photo, or a rushed change that simply removes the multiple-face rejection could embed all detections without a verified face-to-subject association. That would violate individual authorization and could include minors/unknown faces.
- **Recommended fix:** Keep the selfie engine contract separate. Design a photo-indexing pipeline that enumerates detections but emits an embedding only for each explicitly reviewed, gallery-scoped subject/media eligibility edge; skip unknown/ambiguous detections and apply the unresolved minor gate before inference/persistence.
- **Required tests:** Zero/one/many face photo fixtures; authorized subset from a multi-face image; unknown and unauthorized detections skipped; minor/unknown-age excluded; ordering and detector-row-to-eligibility association cannot be confused.
- **Owner approval:** Subject evidence/association and minor policy decisions required; implementation separately authorized.

### A-11 — Production gallery image formats differ from evaluation engine input contract

- **Severity:** P1 compatibility/integration blocker.
- **Evidence:** `ai-service/evaluation/images.py:85-101` accepts only bounded PNG bytes or BGR `uint8` arrays. The existing private media route allows JPEG, PNG, WebP, AVIF and GIF at `src/app/gallery/[token]/media/[mediaId]/route.js:105-127`; upload originals are not guaranteed to be PNG. YuNet/SFace adapters consume validated BGR arrays.
- **Scenario / impact:** A future worker that forwards ordinary gallery originals to the evaluation engine will reject supported JPEG/WebP/AVIF/GIF media or apply inconsistent orientation/color/animation behavior. A hurried conversion could bypass pixel/byte limits or decode untrusted image bombs.
- **Recommended fix:** Specify a production decoder and normalization boundary for every accepted media type, with strict encoded/decoded size and pixel limits, EXIF orientation/color policy, animation handling, metadata stripping, and explicit BGR conversion. Do not silently broaden the evaluation parser or treat file extension as validation.
- **Required tests:** Valid/corrupt/oversized inputs for every admitted format; EXIF orientations; animated GIF frame policy; malformed color profiles; decompression limits; output consistency and no disk/persistent selfie artifacts.
- **Owner approval:** Operational image-format limits and privacy/metadata policy need review; actual implementation requires separate authorization.

### A-12 — Model artifacts are pinned and evaluation-verified, but provenance and production rights remain open

- **Severity:** P1 production gate; P2 for evaluation-only work.
- **Evidence:** `ai-service/evaluation/models.json` pins YuNet 2023mar and SFace 2021dec to OpenCV Zoo commit `48b10fa505aeb51fbd127fc60a5c660040e823b7`, with recorded SHA-256 values and `production_authorized: false`. `evaluation/artifacts.py:83-113` verifies source pin, hash, LFS-pointer absence and real OpenCV ONNX parsing before adapter setup. MIT and Apache 2.0 license texts are present. `evaluation/SFACE_COMPLIANCE.md:18` explicitly says exact SFace checkpoint/training data are unknown; commercial and production rights are not approved. The [OpenCV Zoo YuNet documentation](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/face_detection_yunet/README.md) identifies 2023mar as fixed-input and notes OpenCV 5 ONNX Runtime variable-size compatibility differences; the current recorded test runtime is OpenCV 4.10.0. The [SFace compliance issue](https://github.com/opencv/opencv_zoo/issues/313) asks about exact training-data provenance.
- **Scenario / impact:** Deployment with an unreviewed license/provenance assumption can create redistribution/commercial exposure; an OpenCV/backend upgrade can change model parsing or input-size behavior. Evaluation checks do not establish production authorization or accuracy.
- **Recommended fix:** Keep current evaluation-only manifest gate. Obtain evidence tied to this exact SFace hash; review model and OpenCV package licenses separately; pin and test the intended production OpenCV/backend; retain model source/checksum and notice artifacts. Do not authorize model distribution/use based only on license labels.
- **Required tests:** Exact artifact source/hash/protobuf validation; model initialization on the intended runtime/backend; supported image shapes and varying dimensions; 128D/finite/nonzero output; performance/resource limits; authorized representative accuracy/false-match validation before any production threshold.
- **Owner approval:** Explicit licensing/provenance and production model authorization required; real-photo validation requires separately authorized fixtures.

### A-13 — Feature vector norm and similarity semantics require an explicit storage contract

- **Severity:** P2 model/integration quality gate.
- **Evidence:** `ai-service/evaluation/sface.py:92-109` checks that the feature is 128-dimensional, finite and non-zero but does not explicitly L2-normalize it. Its `cosine_similarity` normalizes operands during the cosine calculation at lines 112-120. The proposed AI schema stores `vector(128)` while metric/index operator and threshold remain unresolved.
- **Scenario / impact:** A future caller may treat raw feature dot product or L2 distance as cosine, or assume stored vectors are normalized; score behavior and index operator could diverge from evaluation metrics.
- **Recommended fix:** Specify whether storage preserves OpenCV output or normalizes a copy; explicitly select pgvector operator and score conversion after benchmarking against the adapter's cosine calculation. Never interpret the reference evaluation threshold as production threshold.
- **Required tests:** Stored/query vector norm policy, cross-implementation score agreement, extreme finite vectors, dimensions, NaN/zero rejection, and exact-vs-indexed ranking/recall tests.
- **Owner approval:** Metric/threshold and production accuracy decisions remain owner/security/model gates.

## Overall answer

The existing architecture can be a foundation for a safe Phase 4, but **it cannot be considered safe to implement based only on approving the current owner checklist**. Close A-05 through A-08 and the runtime-role finding in [security findings](phase4-security-findings.md), verify provider/storage and role evidence, and then separately authorize implementation. Today, evaluation functionality remains isolated and production face search is absent.

## 2026-12-02 — Security foundation implementation addendum

The findings above preserve the audit-time evidence and status. The following implementation was subsequently added and tested locally; this addendum updates status only where evidence supports it.

- **A-05, assertion resource binding:** a reusable validation reference binds gallery, visitor, consent, verified identity reference, operation, media, subject authorization, authorization generation, request ID, and idempotency key; it rejects undeclared request fields. Synthetic tests cover substitution, altered payload, expiry, replay and same-operation retry. Production signing/key management, durable replay/idempotency storage, authoritative authorization lookup and endpoint integration remain open.
- **A-06, deletion/index race:** a SQLite synthetic reference store models authorization generations, invalidation, exact job/media/subject lease binding, stale or substituted-worker rejection, pending subject/gallery/media deletion filtering, exact active-consent checks, gallery-bound idempotency, retryable deletion and restart recovery. This is a local single-store reference test, not proof of atomic ordering across the approved Prisma and AI PostgreSQL databases. Distributed fence installation, transaction/outbox semantics and backup restore reconciliation remain P1 blockers.
- **A-07, gallery constraints:** the reference store uses composite gallery-scoped keys and foreign keys for synthetic media, authorization, job, embedding, search and deletion records. Production Prisma/SQL structures and query-by-query enforcement remain unimplemented and unauthorized.
- **A-10, multi-face contract:** synthetic per-detection authorization processing now excludes unknown, unauthorized, pending and minor detections and isolates per-face failures. It does not change the evaluation selfie engine or establish face-to-subject identity. Operational media decoding and reviewed eligibility evidence remain open.
- **Runtime database role ownership/DDL:** the checker now rejects runtime-owned protected relations and excessive in-schema privileges; isolated PostgreSQL 18.4 tests cover the new cases. Actual deployment role/grant evidence is still required.

Verification: the isolated database suite reported **28 passed**; focused security reference tests reported **32 passed**; full `ai-service` tests reported **266 passed, 4 skipped, 1 warning**. Synthetic fixtures only; no customer photos, real biometric data, production database or deployed service were used. `FACE_SEARCH_ENABLED` remains false. These reference foundations reduce implementation uncertainty but do not make the architecture implementation-ready: the P1 owner, production enforcement, cross-store race, storage/media, environment and operational blockers remain.
