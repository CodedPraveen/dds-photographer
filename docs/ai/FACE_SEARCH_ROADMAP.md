# DDS Photographer Face Search Roadmap

Owner-approved product direction recorded 2026-12-07. This is the official
five-phase Face Search product roadmap for the single-photographer DDS website.
All five phases form the intended product. Production implementation of each
phase requires separate approval and verification against the repository's
architecture, privacy and security records. `FACE_SEARCH_ENABLED=false` remains
mandatory.

## Status and numbering

**Implemented** means present and usable in its stated scope. **Evaluation Only**
means isolated prototype or test functionality. **Partially Implemented** means
only identified parts exist. **Planned** means approved product direction awaiting
implementation authorization. **Not Implemented** means the feature has no current
implementation in the stated scope. Local test evidence does not establish
deployment or production readiness.

These Face Search product phases differ from the website development phases in
the main roadmap, the historical SFace engineering phases in CURRENT_STATE.md,
and evaluation Milestones 7–9. Historical completion of a model adapter or
synthetic service phase does not complete a product phase below.

| Product phase | Current implementation status | Production status |
| --- | --- | --- |
| 1. Recognition Evaluation | Evaluation Only; framework present, authorized accuracy validation incomplete | Not Implemented |
| 2. Background Face Indexing | Approved target architecture; isolated processing and persistence prototypes are Evaluation Only | Not Implemented |
| 3. Gallery-wide Face Search | Approved target architecture; development-only Next.js/Python integration implemented for authorized local galleries | Not Implemented |
| 4. Visitor Selfie Search | Approved target architecture; development-only consent, selfie, withdrawal, and results UI/routes implemented | Not Implemented |
| 5. QR-code Delivery and Personalized Galleries | Partially Implemented through existing private-gallery authorization and development-only face-search results; QR/PIN and production personalized results Planned | Face-search delivery Not Implemented |

## Phase 1 — Recognition Evaluation

| Feature | Status |
| --- | --- |
| Pinned YuNet detection, OpenCV alignment and SFace 128-dimensional embeddings | Evaluation Only |
| PNG preparation, checksums, reviewed per-face boxes and pseudonymous labels | Evaluation Only |
| Separate cohort intake and declared identity/capture/hash separation | Evaluation Only |
| Genuine/impostor comparisons, FAR, TAR, FRR, ROC/AUC and threshold sweeps | Evaluation Only |
| Calibration on a separate cohort, held-out application and robustness/security tests | Evaluation Only |
| Independent authorized datasets and reliable real-image accuracy/calibration conclusions | Not Implemented; inputs missing |

Dependencies include explicitly authorized adult participant images, private
authorization evidence, verified provenance and model licensing review, manual
annotations, independent probe/media captures, and identities exclusive to one
cohort. Keep images, labels, consent records and reports private. Synthetic
fixtures establish test behavior only.

Acceptance requires both cohorts to pass strict readiness and combined separation
checks, sufficient genuine/impostor coverage for the approved statistical protocol,
reproducible accuracy and condition-specific robustness reports, and independently
reviewed threshold trade-offs and limitations. Include uncertainty and failure
counts. Structural readiness alone does not prove statistical sufficiency.
No reliable threshold or real-data accuracy result is currently established.

Evidence resides in the [evaluation progress report](../../ai-service/evaluation/MILESTONES_7_8_9_PROGRESS.md),
[intake status](../../ai-service/evaluation/dataset_intake_status.json), and
[collection guide](../../ai-service/evaluation/DATASET_READINESS.md).

## Phase 2 — Background Face Indexing

| Feature | Status |
| --- | --- |
| Process eligible gallery photos after upload using a background worker | Planned |
| Job lifecycle, retries, failures and recovery for face indexing | Planned |
| Multiple detected faces associated with gallery and original media | Evaluation Only prototype; production workflow Planned |
| Authorized embedding persistence, replacement and deletion | Evaluation Only repository; production lifecycle Planned |

Dependencies include Phase 1 evidence, approved photographed-subject authorization
and association rules, eligible media lifecycle, worker contracts, model versioning,
private storage delivery and isolated persistence. Redis + BullMQ and PostgreSQL
+ pgvector remain selected directions. Existing photo-processing foundation
models and evaluation SQL do not authorize a production biometric schema.

Acceptance requires explicit production design approval, authorized eligible-face
selection, correct per-face gallery/media association, idempotent retry and
replacement, and tests for partial failures, concurrent deletion and recovery.
Deleted, withdrawn, replaced or ineligible records must cease participating in
search according to approved lifecycle rules. Verify cleanup across all approved
stores and prevent retries or restores from resurrecting deleted data.

## Phase 3 — Gallery-wide Face Search

| Feature | Status |
| --- | --- |
| Compare query embeddings only with eligible faces in a selected gallery | Evaluation Only |
| Aggregate face matches into original-media results | Evaluation Only |
| Ranking, thresholding and model/version scoping | Evaluation Only |
| Authorized application integration and private result delivery | Development-only integration implemented; Not Implemented in production |

Dependencies include Phase 2's authorized index, Phase 1's reviewed calibration,
approved service authorization contracts, result semantics and performance targets.
Resolve identity/authorization decisions before issuing production queries.

Acceptance requires gallery-scoped access checks on every query and delivered
media item, approved ranking/threshold/no-match/ambiguity behavior, exclusion of
deleted or incompatible records, and negative tests for cross-gallery reuse,
forged scope, replay and service outages. Results must resolve to authorized
original gallery media and describe possible matches. Verify resource limits,
privacy-safe logging and failure behavior before release.

## Phase 4 — Visitor Selfie Search

| Feature | Status |
| --- | --- |
| Separate optional affirmative face-search consent and notice | Development-only UI/route implemented; production Planned |
| Selfie capture/upload and secure query processing | Development-only UI/route implemented; production Planned |
| Accessible visitor search/results interface | Development-only UI implemented; production Planned |
| Withdrawal, source/derived-data retention and deletion | Development-only withdrawal route implemented; production lifecycle Planned |

All production features in this phase are **Not Implemented**. The current
development flow uses the existing `GalleryFaceSearchConsent` and
`DevelopmentMediaMapping` models plus the routes documented in the API contract;
it does not establish production retention, identity, deletion, or biometric
approval.

Acceptance requires an unchecked-by-default opt-in before collection or processing,
ordinary gallery access when declined, secure bounded query handling, and useful
results with no-match/error paths. Verify withdrawal stops processing and removes
the approved source and derived data, including backup/restore handling. Never
reuse `GalleryVisitor.consent` or `consentedAt`; those mean gallery-entry consent.
Email, mobile, gallery cookies and the shared PIN do not establish personal identity.

## Phase 5 — QR-code Delivery and Personalized Galleries

| Feature | Status |
| --- | --- |
| Signed private-gallery link, gallery-scoped visitor grant and media access | Implemented foundation |
| QR-code generation and gallery entry | Planned |
| Owner-selected shared six-digit gallery PIN workflow | Planned |
| Optional selfie-search entry point and personalized matching-photo results | Development-only implemented; production Planned |

The product phase is **Partially Implemented** through its access foundation.
Dependencies include Phase 4, approved PIN storage/rotation/attempt controls,
QR/link lifecycle, gallery availability and expiry policy, and private delivery.
QR/PIN and production personalized face-search delivery are **Not Implemented**.

Acceptance requires QR entry through the existing private-gallery authorization,
verified PIN abuse controls, revocation and expiry behavior, and an optional search
entry point. Personalized results must stay within the authorized gallery and
respect media eligibility and consent state. Preserve ordinary browsing. Review
the complete QR-to-gallery-to-search-to-result flow, accessibility, security and
deletion behavior before launch. A QR code must not bypass access checks.

## Shared production gates

All phases preserve the existing Next.js authorization boundary and the selected
YuNet/OpenCV/SFace, separate FastAPI/Uvicorn and PostgreSQL/pgvector direction.
No production biometric processing is authorized by this document. No schema,
API, deployment topology or numeric security limit is newly selected here.

Before production implementation, close the relevant owner/privacy/security
decisions for subject evidence, minors, visitor authorization, notice, retention,
withdrawal, deletion, private infrastructure, least privilege, service assertions,
replay protection and redacted observability. Minors remain excluded unless a
separately approved guardian process exists. Before activation, obtain explicit
launch approval and verify operational monitoring, recovery and rollback. Keep
the flag false until that separate approval and verification are complete.

The commercial target topology is recorded in the [production face search architecture](../architecture/production-face-search-architecture.md).
The [production-readiness master plan](../architecture/sface-production-readiness-master-plan.md)
and [privacy specification](../product/FACE_SEARCH_PRIVACY.md) retain their
decision and evidence gates. Video remains on hold. Multi-studio SaaS, payments
and booking are outside this roadmap.

## Evidence limits and older records

The latest recorded intake verification reports 264 Docker evaluation tests
passing with no skips and 25 focused PostgreSQL tests passing. These are local
isolated tests, not deployed-product evidence. Both authorized cohort reports
remain not ready because no inputs were supplied. No new tests were run to
establish recognition quality while writing this roadmap.

Older PROJECT_CONTEXT.md, stack/system/ERD documents and CURRENT_STATE.md contain
dated phase numbering or broad unimplemented statements. Read those statements
in their production scope; evaluation code now exists. Older model inventories
also omit current non-biometric foundation models. The source Prisma schema is
the model authority. This focused roadmap does not rewrite unrelated admin,
storage, deployment or schema history. Outstanding architecture and policy
decisions remain open until explicitly resolved.
