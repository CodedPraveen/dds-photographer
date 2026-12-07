# Phase 1 review and approval package

Prepared 2026-12-07 for the current `face-persistence` working tree.
**Overall status — Partially Implemented, Evaluation Only. Phase 1 is incomplete.**
Every numeric acceptance proposal and collection sample size below is
**UNAPPROVED**. This package records review questions and evidence requirements.
It grants no data-collection, production implementation or activation approval.
Keep `FACE_SEARCH_ENABLED=false`.

## Review sources and current implementation

Read the [official roadmap](../../docs/ai/FACE_SEARCH_ROADMAP.md),
[completion plan](PHASE_1_COMPLETION_PLAN.md),
[reporting progress](PHASE_1_REPORTING_PROGRESS.md),
[statistical methodology](PHASE_1_STATISTICAL_METHODOLOGY.md) and
[statistical progress](PHASE_1_STATISTICAL_PROGRESS.md) with this checklist.

| Area | Verified implementation evidence | Review status |
| --- | --- | --- |
| Detection, alignment and embeddings | `models.json`, `yunet.py`, `sface.py`, `engine.py`; `test_engine.py`, `test_real_models.py` | Evaluation Only; pinned models and synthetic regression evidence exist |
| Preparation, hash/dimension checks and strict annotation validation | `dataset.py`, `dataset_readiness.py`, `accuracy_annotations.py`; readiness/accuracy tests | Evaluation Only; no relaxation proposed |
| Independent cohort intake | `dataset_intake.py`, `test_dataset_intake.py`; subject, capture and checksum reuse rejection | Implemented for evaluation; actual cohorts remain missing |
| FAR/TAR/FRR, ROC/AUC, calibration and retrieval | `accuracy_gallery.py`, `test_accuracy_gallery.py` | Evaluation Only; existing numerical regression assertions preserved |
| Failure accounting, precision/F1, condition reports and provenance | `reporting.py`, `accuracy_gallery.py`, `test_reporting.py` | Evaluation Only; synthetic tests cover failures, exclusions, denominators and input drift |
| Exploratory conditional intervals | `uncertainty.py`, `test_uncertainty.py` | Implemented in uncommitted evaluation work; methodology awaits human review |
| Persistence and isolation | PostgreSQL tests and `PGVECTOR_EVALUATION.md` | Disposable evaluation evidence exists; production implementation absent |
| Authorized accuracy and reliable threshold | `dataset_intake_status.json` and separate cohort readiness reports | Blocked; zero supplied images and unverified actual cohort separation |

Latest recorded suite results are **271 host tests passed, 25 skipped**, and
**296 Docker tests passed, zero skipped**, with the existing Starlette HTTPX
TestClient deprecation warning. See statistical progress for commands and scope.
Host skips require Docker, Linux symlink semantics or a disposable database.
These are previously recorded runs. No recognition or runtime tests were rerun
for this documentation task. Retain exact code/image fingerprints with the
reviewed runs because some statistical work remains uncommitted.

## Statistical review

| Question requiring a reviewer decision | Current behavior and limitation |
| --- | --- |
| What population is being evaluated? | Existing intervals condition on the observed gallery, pipeline and reference threshold. New-gallery generalization is outside their scope. |
| What is independent? | Probe subjects are resampled as whole clusters. Repeated probes and their pair contributions stay together. Independence between subjects is assumed and unverified. |
| What is the estimator? | FAR/TAR/FRR and precision/F1 use pooled scored face-pair contributions. Rank-1 and macro recall average enrolled probes. Subject clustering does not turn these into equally weighted subject means. |
| What failures enter the denominator? | Unscored pairs are outside verification rates; failed queries and relevant media remain in retrieval. Review the explicit potential/scored/unscored accounting before interpreting either. |
| Are samples adequate? | Readiness establishes structure. Pair expansion reuses identities and images. No approved subject count or interval-width criterion exists. |
| Are conditions representative? | Tags are curator-supplied and may overlap. Comparison reports condition on tagged probes against all same-gallery media. Media-only tags have processing outcomes. |
| Does precision transfer to another setting? | Precision/F1 depend on genuine/impostor composition and the chosen threshold. The evaluation mixture must be documented. |
| Are multiple claims controlled? | Current intervals are pointwise. No multiple-metric, multi-condition or threshold-selection correction exists. |

### Confidence intervals requiring approval

Current evaluation defaults are nominal **95%** two-sided subject-cluster
percentile intervals using **2,000** replicates and seed **417**. Their proposed
use for acceptance is **UNAPPROVED**. Confidence controls nominal coverage under
the assumptions; replicate count controls Monte Carlo resolution; the seed
supports reproducibility. None demonstrates adequate real-data sample size or
validated coverage. Small-cluster coverage and sensitivity to replicate count
and seed require review before decision-grade use.

The implementation withholds intervals for fewer than two contributing subjects,
invariant resamples, or undefined resample denominators. The two-subject check
is a computational boundary, not a collection recommendation. Missing cohorts
and unsupported metrics have separate statuses. Zero observed errors or all
failures do not supply a meaningful zero-width uncertainty bound. An available
interval retains `statistical_sufficiency: not_established`.

Current intervals cover reference-threshold FAR/TAR/FRR and precision/F1, plus
unthresholded rank-1 and macro recall. AUC/ROC bands, gallery-side variability,
calibration-selection uncertainty, calibrated operating-point intervals,
thresholded retrieval intervals and image-failure intervals are unsupported.
Do not transfer a reference-threshold interval onto a selected calibrated
threshold. Record any required extension as a prerequisite with new verification.

## Candidate performance gates — UNAPPROVED

The following values are discussion starting points selected for review, without
real-data results, risk validation or a sample-size calculation. They are
evaluation-goal proposals only. They are not production safety claims, approved
matching-score thresholds, code changes or scientifically validated cutoffs.
The reviewer may replace or reject every value before data collection.

| Metric | UNAPPROVED candidate gate | Purpose and limitation |
| --- | --- | --- |
| FAR | Upper confidence bound at most **1%** at a frozen threshold | Candidate false-match risk budget for planning; pair FAR does not bound the chance of any false result across a gallery. Existing small pilot and zero-event intervals cannot substantiate it. |
| TAR | Lower confidence bound at least **90%** on scored genuine pairs | Candidate minimum genuine-match sensitivity; excludes processing failures and therefore requires end-to-end failure review. |
| FRR | Upper confidence bound at most **10%** on the same genuine population | Companion expression of the TAR proposal. It is not an additional independent performance claim. |
| Rank-1 | Lower confidence bound at least **90%** among enrolled probes | Candidate first-result usefulness gate; applies to unthresholded ranking and does not measure false results for unenrolled visitors. |
| Macro recall at K | Lower confidence bound at least **90%** at **K = 5** | Candidate top-five retrieval usefulness gate. Relevant-media counts and gallery size affect interpretation; neither five results nor 90% is approved UX or quality policy. |

The proposed gates use confidence bounds to expose uncertainty. Whether nominal
95% pointwise intervals are appropriate for these gates remains **UNAPPROVED**.
Acceptable interval width and multiplicity policy are undecided. No precision,
F1, AUC or per-condition pass threshold is proposed here; approve their reporting
role and any required limits separately. Likewise, an acceptable processing-failure
budget and unenrolled-query false-result criterion remain open.

The current calibrated operating-point uncertainty is unsupported, so these
bound-based gates cannot yet be evaluated for a selected calibrated threshold.
Approving candidate targets alone cannot close that implementation gap. A
withheld or unsupported interval means the relevant gate has no passing evidence.
Do not substitute the point estimate, change the gate after seeing held-out
results, or treat zero observed false matches as acceptance.

The existing experimental similarity threshold in `gallery.py` remains unchanged.
It is a score cutoff, distinct from the FAR/FRR rate limits above, and is not an
approved operational matching threshold.

## Cohort design and sample-size proposals — UNAPPROVED

Both cohorts require explicitly authorized adults, multiple identities, manually
reviewed per-face boxes, genuine/impostor coverage within each probe's gallery,
and independent probe/media source captures. Calibration identities must never
occur in evaluation. Shared source derivatives retain the same capture ID.
Use one private subject inventory across both cohorts and review physical-person
associations manually. IDs and checksums alone cannot prove independence.

| Inventory | Purpose and limitations |
| --- | --- |
| Structural example of two identities, one probe and one two-face media image per cohort | Existing validator example only. Across cohorts it is four adults, four images/captures and six faces. It supplies just one potential genuine and one impostor comparison per cohort. It cannot support meaningful calibration or reliability claims. |
| **UNAPPROVED pilot of 20 adults per cohort**, one probe plus two independent single-face media captures per adult | Carries forward the completion-plan pilot. Across two cohorts it is 40 distinct adults and 120 images/captures. Intended to exercise intake, failures and review workload. It is not a confirmatory sample-size recommendation. |
| **UNAPPROVED pilot pair inventory**, one gallery per cohort | At full processing success, the preceding design yields 40 genuine and 760 impostor comparisons per cohort. These are prospective counts, not results or independent trials. One gallery cannot establish cross-gallery performance. |
| Confirmatory cohort size, galleries, independent sessions and condition quotas | **UNAPPROVED and unspecified.** A statistical reviewer must derive them from the approved claims, dependence, desired confidence/precision and failure allowance before collection. No finite pilot count is asserted sufficient here. |

Do not add condition quotas by guessing. The review must cover lighting, pose,
blur, resolution, occlusion, multiple faces, no-face media and unenrolled queries,
with explicit counts of independent subjects/captures for each intended claim.
All people in a group image must meet eligibility and belong to the same cohort.
Unsupported/corrupt inputs remain synthetic negative-test cases, outside eligible
recognition-quality data. Keep any separately reserved test set outside tuning.

## Authorization and decisions before collection

All rows below require a recorded decision before accepting participant images.
This document does not start collection. Store approval and consent evidence
privately, separately from the biometric dataset and outside Git.

| Decision | Required accountable review and record |
| --- | --- |
| Evaluation purpose and scope | Owner approves intended claims, permitted processing and disclosure; independent evaluation reviewer confirms protocol |
| Eligibility and permission evidence | Owner/privacy reviewer approves adult-only verification and authorization process; curator checks every depicted person; exclude minors and uncertain cases |
| Notice and voluntary participation | Privacy reviewer approves purpose-specific notice, affirmative permission, withdrawal and contact process; `GalleryVisitor.consent` is never reused |
| Identity and capture provenance | Curator/reviewer approves subject association evidence, uncertainty exclusions, cohort allocation and independent-capture criteria |
| Model/data rights | Responsible reviewer records model and dataset provenance/licensing permission appropriate to evaluation |
| Statistical protocol | Statistical/evaluation reviewer approves population, sampling unit, design, sample size, intervals, targets, failure handling and multiplicity |
| Data protection and lifecycle | Owner/privacy/security reviewers approve named access roles, private location, encryption/access safeguards, retention/deletion deadlines, derived-data/backups and withdrawal handling |
| Roles and independence | Name the curator, annotation reviewer, threshold selector, held-out evaluator and final reviewer; record conflicts of interest and held-out access controls |
| Freeze and change control | Owner/evaluator approves calibration freeze, handling of deviations and when fresh held-out data is required |

Use no public-photo source, gallery visitor contact data, or gallery-entry
permission as a shortcut. Keep participant names, emails and phone numbers out
of manifests. Use pseudonymous IDs and paths; keep identity mapping separately
under restricted access. Do not upload private photographs, embeddings, labels
or consent documents to Git or external services. Ordinary gallery access
remains available without face-search participation. No production biometric
processing or new consent schema is authorized here.

## Annotation and independent evaluation procedure

1. After pre-collection approvals, the curator checks private authorization and
   adult eligibility, stages exact supported PNG bytes and records source lineage.
   Run existing preparation separately for calibration and evaluation.
2. Annotate every counted face on the exact staged original-pixel image using
   `[x, y, width, height]`. Review subject-to-box associations, counts, bounds and
   orientation. Leave unresolved cases excluded with an existing permitted reason.
3. A second reviewer inspects every eligible association and cohort assignment
   against authorized provenance. Set `annotations_verified` only after review.
   Keep reviewer evidence outside the manifest; invent no new schema fields.
4. Run separate intake and combined separation checks. Assemble and strictly
   recheck the existing runner's combined manifest, preserving hashes and IDs.
   Fix actual causes and rerun checks; never change IDs or tolerances to hide
   source reuse or ambiguous annotations. Freeze manifests, images and protocol.
5. Restrict held-out scores/results to the designated independent evaluator.
   Select thresholds using calibration only and record the frozen choice with
   model/configuration hashes before reviewing final evaluation results.
6. The current CLI computes both splits in one invocation. Review must approve
   an enforceable freeze/access procedure or require an evaluation-only staged
   workflow before treating it as a prospective calibrated assessment. Existing
   reference-threshold CIs do not resolve this procedural issue.
7. Execute the approved held-out and robustness protocol, including failed
   samples and exclusions. Independently reproduce counts, scores/decisions and
   report fingerprints. Record all deviations and the need for fresh held-out
   identities after tuning. No post-hoc target changes without a new protocol.

## Phase 1 completion evidence checklist

Every item remains unchecked until its reviewer records the exact evidence
artifact, version/hash, scope, date and disposition. Existing code/tests may be
accepted as supporting evidence without marking real-data validation complete.

| Complete | Item | Evidence required for approval |
| --- | --- | --- |
| [ ] | Pre-collection decisions closed | Signed decision register covering every row above, named reviewers and unresolved conditions |
| [ ] | Model/data rights reviewed | Pinned model hashes, sources, evaluation permissions and private participant authorization references |
| [ ] | Adult eligibility and privacy verified | Curator audit of every eligible depicted person; private access/retention/withdrawal records; zero uncertain eligible cases |
| [ ] | Cohorts ready and independent | Both strict reports plus combined readiness, private subject/capture lineage review and zero separation violations |
| [ ] | Annotation review complete | Exact PNG/checksum inventory, second-review sign-off and zero unresolved boxes/associations |
| [ ] | Sample size and conditions justified | Approved statistical design and condition quotas; actual independent participant/capture/gallery counts and gaps |
| [ ] | Calibration frozen | Calibration-only distributions and selection rule, frozen score cutoff/configuration and pre-held-out review timestamp |
| [ ] | Required interval support available | Verified implementation for every approved gate and operating threshold, boundary-case policy, coverage/sensitivity evidence and explicit unsupported items |
| [ ] | Baseline and retrieval assessed | Authorized held-out report with denominators, failures, exclusions, rates, retrieval and uncertainty at approved thresholds |
| [ ] | Acceptance gates evaluated | Approved numeric limits and confidence rule, actual bound comparisons, reviewer disposition; no undefined bound treated as passing |
| [ ] | Robustness/security evidence complete | Condition reports, no-face/multi-face/invalid-input outcomes, gallery isolation, credential refusal and failure/recovery matrix |
| [ ] | Regression verification complete | Exact code/image versions, host and isolated Docker/PostgreSQL results, required integration tests executed, skip/warning review, compilation and diff checks |
| [ ] | Reproducibility confirmed | Frozen private inputs, source/model/dependency/container fingerprints, commands and repeat-run reconciliation |
| [ ] | Lifecycle exercised | Approved evaluation-data withdrawal/deletion procedure and scoped execution evidence, including derived copies/backups as applicable |
| [ ] | Independent review and Phase 1 disposition | Reviewer findings/limitations, conflict resolutions and owner sign-off explicitly limited to Recognition Evaluation |

Approval record template

| Decision/item ID | Approve / reject / revise / blocked | Exact approved value and scope | Reviewer and role | Date | Evidence/version | Conditions and follow-up |
| --- | --- | --- | --- | --- | --- | --- |
| Unassigned | Pending | None | Unassigned | Unset | Unset | No approval recorded |

## Differences and unresolved conflicts in the source records

| Records involved | Difference or open issue | Required review handling |
| --- | --- | --- |
| Completion plan remaining gaps versus reporting/statistical progress and code | The plan predates implemented precision/F1, accounting and exploratory intervals. Its broad “needs reporting work” status is dated; real-data validation remains open. | Review current code/test evidence alongside history. No older file is silently rewritten here. |
| Roadmap evidence snapshot versus statistical progress | 264 Docker tests in the roadmap versus 296 in later statistics work; the counts refer to different code snapshots. | Record the exact reviewed source/image and latest reproducible run. Neither count proves recognition quality. |
| Completion plan independence requirement versus conditional bootstrap methodology | The collection protocol needs genuine/impostor subject/capture separation; the bootstrap additionally assumes independent probe subjects and fixes gallery composition. Structural separation does not establish that statistical assumption or new-gallery coverage. | Approve a restricted fixed-gallery claim or require an expanded sampling/inference design. |
| Calibration completion gates versus implemented interval scope | The plan calls for frozen calibrated performance evidence, while current CIs cover the experimental reference only and omit selection uncertainty. | Decide the required calibrated inference method and workflow. This is an unresolved methodological dependency. |
| Numerical proposals here versus existing methodology | Earlier records select no numeric acceptance limits; this package introduces UNAPPROVED candidate values solely for the requested review. | No policy has changed. Record explicit approval/revision before collection and freeze before held-out review. |
| Pilot collection proposal versus reliability acceptance | Twenty adults per cohort is a workload/debugging pilot. Nothing in the methodology establishes it can satisfy the proposed uncertainty-bound gates. | Require an independently justified confirmatory design; do not promote the pilot to sufficient evidence. |

No mutually approved conflicting numeric targets were found. The methodological
dependencies above remain unresolved; this package selects no resolution.
Phase 1 approval must identify its inference scope and remaining limitations.
Production implementation, later product phases and activation continue to
require separate approval and verification.
