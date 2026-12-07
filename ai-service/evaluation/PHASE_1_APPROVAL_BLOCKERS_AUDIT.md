# Phase 1 approval blockers technical audit

Prepared 2026-12-07 against the current `face-persistence` working tree.
**Status — Evaluation Only. Phase 1 remains incomplete.** Recommendations below
are proposals for human review. No acceptance policy, sample size, confidence
method or collection permission is approved by this audit.
`FACE_SEARCH_ENABLED=false` remains mandatory.

## Scope and inspected evidence

Reviewed the [review checklist](PHASE_1_REVIEW_CHECKLIST.md),
[statistical methodology](PHASE_1_STATISTICAL_METHODOLOGY.md),
[completion plan](PHASE_1_COMPLETION_PLAN.md), and the current
[calibration runner](accuracy_gallery.py), [uncertainty implementation](uncertainty.py),
[reporting helpers](reporting.py), [annotation validator](accuracy_annotations.py),
[readiness auditor](dataset_readiness.py), [intake checker](dataset_intake.py) and
their existing synthetic tests.

No implementation file changed. This audit contains no newly executed evaluation
or recognition results. Existing regression evidence does not establish a
statistical coverage guarantee or prevent human tuning after held-out review.

## 1. Calibrated-threshold uncertainty

### Existing implementation

`verification` evaluates observed score cutoffs and selects the highest observed
TAR satisfying each requested empirical FAR target. It retains the earlier
point on a TAR tie. The ROC starts with a null-threshold reject-all point, so a
selected operating point can represent rejecting every comparison. That case
must remain explicit in any freeze record. `apply_calibration` applies the
calibration-selected threshold to evaluation scores. It returns point estimates.

`evaluate_split` accumulates subject-grouped numerator/denominator contributions
only at the existing experimental reference threshold for verification and
precision/F1. Retrieval contributions use unthresholded ranking. `cluster_intervals`
resamples whole probe-subject clusters using multinomial weights and recomputes
the pooled ratios. Defaults are nominal 95% confidence, 2,000 replicates and
seed 417. Reported endpoints are percentile quantiles.

Included uncertainty is variation in the observed query-subject clusters under
the stated fixed-gallery, fixed-pipeline, fixed-reference-threshold interpretation.
Repeated probes of a subject stay together. Different contributions preserve
pair weighting for verification and probe weighting for macro retrieval.

Excluded uncertainty includes gallery composition, media-side sampling, related
subjects or shared-session clustering beyond declared subject groups, annotation
errors, processing/model changes, threshold selection, and simultaneous claims.
AUC bands, selected-threshold intervals and thresholded retrieval intervals are
unsupported. Zero/all-event or invariant bootstrap samples yield no interval.
Undefined resamples also cause withholding. `statistical_sufficiency` remains
`not_established` even when an exploratory interval is available.

### Technical recommendations

| ID | Existing implementation | Technical gap | Proposed solution and assumptions | Human approval required |
| --- | --- | --- | --- | --- |
| U-1 | Conditional intervals at the reference threshold; selected-threshold point estimates | No interval for the actual frozen choice | Parameterize evaluation contributions by a verified frozen cutoff and apply subject-cluster resampling to held-out queries. This estimates performance conditional on that particular frozen calibration result and fixed gallery. It does not include repeated-calibration variability. | Approve whether this conditional estimand satisfies any acceptance claim, the threshold to assess and its sampling assumptions. |
| U-2 | Subject grouping and calibration selection logic already exist separately | No propagation of calibration-sample variation | On calibration data only, resample independent subject clusters and rerun the complete approved selection rule, including candidate set, tie rule, FAR target and reject-all handling. Report the selection distribution and infeasible/degenerate replicate counts. This diagnoses threshold stability; it does not by itself produce a held-out performance interval. | Approve independent unit, instability summary and treatment of infeasible selections before running it. |
| U-3 | Identity-disjoint cohorts and deterministic point selection | No joint estimate of calibration-selection and evaluation-sampling uncertainty | Consider two-cohort resampling. Resample calibration clusters, reselect the threshold, independently resample held-out query clusters and assess that replicate's selection. Keep labels fixed and never use held-out scores in selection. Use the full selection pipeline in every replicate. This targets variability of the selection-and-assessment procedure, distinct from U-1. | Approve the procedure-level estimand, resampling hierarchy, coverage study and access controls. |
| U-4 | Gallery scope and subject labels exist | Probe-only resampling cannot establish new-gallery generalization | If the claim includes new galleries, consider a hierarchical gallery/subject/session design with enough independent galleries and suitable multi-role subject weighting. Resample all records associated with a subject consistently across probe and media roles. Rebuild pair eligibility/ranking for the resampled population. Shared identities and group photos require explicit dependence handling. | Approve target population, gallery/subject/session hierarchy, and whether a hierarchical or crossed design is warranted. |
| U-5 | Current method withholds unsupported/degenerate intervals | Rare-event and small-cluster coverage is unverified | Use a prereviewed synthetic coverage study of candidate procedures across plausible subject heterogeneity, gallery sizes, missing embeddings and boundary events. Examine coverage, width, instability and sensitivity to replicate count. Any model-based rare-event alternative requires explicit model assumptions. | Approve simulation scenarios, interval method, diagnostic criteria and boundary-event treatment. No reliable sample-size cutoff follows from code defaults. |

U-3 can use one independent calibration/evaluation resample pair per replicate
or an explicitly nested design with multiple assessment draws per calibration
draw. The reviewer must specify the estimand and combination rule. The number of
draws alone cannot fix dependence, selection bias or inadequate independent data.
Replicate thresholds must never replace the approved single final frozen cutoff.

Any media-side resampling must preserve the fact that two sampled copies of the
same identity are the same person. Creating fresh subject aliases would corrupt
genuine/impostor classification. Bootstrap weights belong to an internal analysis
representation; the real input manifest must still pass unchanged strict rules.
Retaining score-to-subject/media associations for U-2 through U-4 would require
restricted in-memory or private evaluation artifacts. Existing sorted aggregate
score arrays alone lack the associations needed to reconstruct those resamples.

Independent validation and repeating the full selection procedure in resampling
are general methodological principles. The cited prediction-model guidance is
supporting background; it does not validate a DDS face-matching interval design.
[TRIPOD statement](https://doi.org/10.1136/bmj.g7594),
[TRIPOD explanation of repeating selection during bootstrap](https://www.limbic-cenc.org/wp-content/uploads/Moons-2015-Tripod-explanation-and-elaboration-AnnIntMed.pdf).

## 2. Held-out evaluation isolation

### Existing implementation and leakage paths

Strict validation rejects cross-split subject IDs, source capture IDs and hashes,
duplicate eligible image hashes, probe/media capture reuse and duplicate scoped
media IDs. Intake checks each cohort and then combines them for cross-cohort
validation. These checks establish declared separation; manual provenance review
is still required for aliases and transformed copies.

The selector receives calibration scores only. This is a genuine code boundary.
However, the same invocation scans both cohorts and outputs evaluation genuine
and impostor arrays, ROC points, threshold sweeps and evaluation-derived
`operating_points`. The latter are exploratory held-out-derived cutoffs, even
though `apply_calibration` does not use them. An operator can inspect these fields
and rerun with revised targets, preprocessing, annotations, exclusions or model
choices. This is a leakage path through human iteration.

The default strict runner requires an evaluation split but can accept no
calibration split, in which case calibrated choices are absent. Smoke mode
relaxes selected checks only for authorized synthetic inputs and produces no
applied calibration thresholds. Neither route proves prospective freeze/access
isolation. There is no implemented evaluation access ledger or stage-specific
approval verifier.

| ID | Existing implementation | Technical gap | Proposed solution | Human approval required |
| --- | --- | --- | --- | --- |
| I-1 | Separate manifests and combined strict separation | Calibration operator can mount/read both cohorts | Create evaluation-only calibration and final-assessment entry points. Calibration mounts only its cohort; an independent custodian performs combined separation checks privately. Keep evaluation bytes and reports inaccessible to the selector. | Approve custodianship, access roles and the meaning of held-out access. |
| I-2 | One CLI emits both cohorts and evaluation-derived choices | Results can influence subsequent choices despite code-level score separation | Final assessment consumes a freeze artifact and emits only prespecified held-out metrics at frozen choices. Keep diagnostic evaluation-derived sweeps restricted or defer their release until disposition. Record every assessment run and access. | Approve release timing, reviewer access, report fields and permitted reruns. |
| I-3 | Reviewed annotations and exclusion reasons are required | Post-score relabelling, selective exclusion, condition selection or repeated peeking can change conclusions | Freeze labels, eligibility, conditions and protocol. Resolve annotation disputes through a blinded reviewer and versioned deviation record. Distinguish integrity corrections from tuning and require explicit disposition before rerunning. | Approve deviation policy and conditions requiring new held-out identities. |
| I-4 | ID/hash checks reject declared reuse | One person can be assigned aliases; derivatives can have different hashes; linked captures may cross roots | Maintain a restricted shared provenance inventory with physical-person verification and capture lineage. Custodian signs off separation across original and transformed images. | Approve evidence standard, privacy scope, reviewer accountability and uncertain-case exclusions. |
| I-5 | Synthetic fixtures permit development without real inputs | Tool/model choices may be tuned using repeatedly exposed final images | Develop and debug on synthetic fixtures and authorized calibration/development data. Reserve final identities and their results from development decisions. If exposed results lead to tuning, classify them as development evidence and review a fresh final cohort requirement. | Approve the dataset-use history and whether an exposure invalidates final-assessment status. |

“Untouched until final evaluation” needs an explicit operational definition.
Authorization and annotation reviewers must inspect source images, and readiness
decodes eligible PNGs. A workable proposed interpretation permits blinded
custodian annotation/integrity work but prohibits model scoring, exploratory
recognition outcomes and developer/selector access before the freeze. If the
owner instead requires zero pre-freeze byte access, that conflicts with prior
manual annotation and readiness and needs a different workflow. This audit
does not choose between these interpretations.

## 3. Reproducible threshold freeze

### Existing implementation

Reports contain model IDs/versions/hashes, manifest and image fingerprints,
source/lock fingerprints, runtime information, reference threshold, FAR targets,
K, IoU, detector settings and selection outputs. Inputs are rehashed before
report emission. This detects some input drift. A run ID, timestamp and hashes
do not prove reviewer approval, tamper-resistant custody or that outputs were
unseen before the freeze.

### Proposed artifact and procedure

All fields below are a proposed evaluation-artifact contract, not an existing
endpoint, schema or implemented authorization mechanism.

| ID | Existing implementation | Technical gap | Proposed solution | Human approval required |
| --- | --- | --- | --- | --- |
| F-1 | Reproducibility metadata and calculated thresholds | No immutable, approved freeze object | Create a private, versioned freeze manifest that binds the exact selection and all inputs below, with a digest over its exact serialized bytes and separate attestation referencing that digest. | Approve artifact format, custody, attestation mechanism and named approvers. |
| F-2 | Input hashes checked within a run | No final-assessment check against an approved freeze | Validate freeze evidence before mounting/opening held-out images for inference. Reject changed model/code/configuration, wrong cohort fingerprints, missing calibration evidence, smoke artifacts and unapproved choices. | Approve validation contract and fail-closed conditions. |
| F-3 | Explicit manual/configuration choices remain possible | No revision/revocation or release history | Make each freeze immutable, record its parent/revision and disposition, and bind the final report to one approved digest. Preserve rejected/superseded artifacts privately. Treat changes as a new review event. | Approve revision, revocation, retention and audit requirements. |

Proposed contents of the freeze manifest

- Scope, protocol version and inference claim, including conditional versus
  procedure-level uncertainty and the approved acceptance rule.
- Pinned YuNet/SFace versions, exact model artifact and model-manifest hashes,
  preprocessing/alignment/detector configuration and similarity definition.
- Evaluator source hashes, dependency lock, installed runtime versions and exact
  container image digest. Include all selection and reporting arguments.
- Calibration manifest hash, eligible-image hashes, reviewed readiness report
  hash, provenance sign-off reference, exclusions and cohort-use history.
- Custodian-attested held-out manifest/image fingerprints, split allocation and
  combined separation report hash. These can be recorded without giving the
  threshold selector access to images or recognition results.
- Full selection rule, candidate set, inclusive comparator, tie-break rule,
  calibration FAR target and the exact chosen cutoff. Represent reject-all as
  an explicit state consistent with the existing null-threshold semantics.
- Calibration score/report artifact hashes, uncertainty method/configuration,
  fixed K/conditions and handling of failures, undefined metrics and deviations.
- Approval evidence references with reviewer roles, timestamp, approved digest,
  limitations and authorization to execute the designated final assessment.
  Keep identity/consent evidence in separate private records.

Proposed execution order

1. Obtain protocol, privacy and collection approvals. A custodian partitions and
   reviews authorized adult cohorts, freezes annotation/integrity inventories
   and attests combined separation without releasing held-out outcomes.
2. Run calibration-only tooling with no held-out image mount or credentials.
   Produce the reproducibility/selection evidence and privately review it.
3. Finalize the freeze manifest and approval attestation. Record the held-out
   access state and seal the evidence before any held-out recognition inference.
4. The independent evaluator verifies freeze digests and approvals, then gains
   read-only access to the final cohort and performs the prespecified assessment.
   Full strict readiness remains required; approval cannot waive an input error.
5. Bind output to the approved freeze and exact assessed input hashes. Review
   outcomes once according to the access/release policy. Record failures and
   permitted reproduction separately from attempts to improve the result.
6. After any performance-informed change, create a new protocol/freeze and
   obtain a reviewer decision on fresh held-out data before a new final claim.

None of these stage controls is currently implemented. A future synthetic test
suite should prove that calibration never opens a held-out path, final assessment
does not invoke selection, tampered/missing approval fails before image access,
and digest/configuration drift rejects the run. Preserve the existing readiness,
authorization and isolation tests alongside those additions.

## 4. Dataset sufficiency

### Existing proposals and evidence

The completion plan's pilot is **UNAPPROVED**: 20 distinct adults per cohort,
one probe and two independent single-face media captures per adult. Across the
two cohorts this is 40 adults and 120 source images. With one gallery per cohort
and full processing success, each cohort would have 40 genuine and 760 impostor
comparisons. These are prospective inventory calculations. Shared probes/media
make the comparisons dependent. The pilot was proposed for workflow and failure
discovery, with no validated precision or reliability claim.

Structural readiness requires multiple identities and both pair classes. The
two-subject bootstrap computability check and the nominal confidence level are
not sufficiency criteria. The review checklist's numeric performance candidates
remain unapproved and unsupported by actual cohort results. No authorized cohort
has been supplied.

| ID | Existing implementation | Technical gap | Proposed solution and evidence needed | Human approval required |
| --- | --- | --- | --- | --- |
| S-1 | Counts of images, identities, captures and pair coverage | No approved claim-specific sample-size rationale | Define estimand, risk limit, confidence/width goal, gallery size and enrollment mixture first. Assess sample size in independent adults, galleries and sessions as appropriate. Document how missing processing and condition strata affect effective counts. | Approve target claim, limits, desired precision and independent unit. |
| S-2 | Pilot inventory and synthetic metric tests | No plausible variance/dependence or failure evidence | If separately authorized, use a pilot for nuisance estimates, annotation workload and selection stability. Combine those estimates with sensitivity ranges and synthetic planning scenarios; preserve a separate final cohort. | Approve pilot purpose, data-use limits and whether pilot identities are excluded from final assessment. |
| S-3 | Subject bootstrap is exploratory and boundary samples are withheld | No coverage/power/width justification for the candidate gates | Evaluate candidate cohort designs under plausible dependence, rare-event rates, gallery composition and failure mechanisms. Measure achieved interval coverage, width, unavailable-interval frequency and selection instability. Publish assumptions and sensitivity, without treating simulations as real recognition outcomes. | Approve planning scenarios, decision criteria, method and confirmatory inventory before collection. |
| S-4 | Conditions are optional tags with observed counts | Sparse strata and correlated repeated captures can hide unsupported claims | Plan independent subject/capture coverage by each intended condition and gallery scope, plus unenrolled queries and multi-face/no-face behavior. Allow failure/withdrawal attrition without selective post-hoc substitutions. | Approve quotas, recruitment scope, attrition rules and which subgroup claims are required. |

Evidence for justification must include the reviewed protocol, model/threshold
selection procedure, sampling frame, dependence assumptions, expected failures,
planned condition inventory, simulation/planning code versions and reviewer
reasoning for the chosen cohort sizes. Raw comparison totals alone are inadequate.
No revised numeric sample size is selected by this audit.

## Decision and implementation sequence for review

The following is a proposed dependency order, with approval pending at every step.

| Step | Existing implementation | Technical gap | Proposed action | Human approval required |
| --- | --- | --- | --- | --- |
| 1 | Review package and exploratory method exist | Estimand and acceptance policy unresolved | Resolve fixed-gallery/fixed-choice versus procedure/new-gallery claims and define held-out access. | Owner, independent evaluation/statistical and privacy reviewers record scope. |
| 2 | Calibration function and reproducibility helpers exist | No staged freeze enforcement | Specify calibration-only, freeze-validation and final-assessment contracts; test with synthetic data before real inference. | Approve evaluation-only implementation scope and custody. |
| 3 | Reference bootstrap exists | Selected-threshold and broader uncertainty absent | Implement the approved U-1/U-2/U-3/U-4 subset and test its assumptions and edge cases. | Approve method and required coverage evidence; no automatic choice here. |
| 4 | Intake and annotation workflow exist | Authorized inputs and justified cohort sizes absent | Finalize sufficiency plan and obtain explicit data permission before collection. | Approve S-1 through S-4 and all pre-collection privacy decisions. |
| 5 | Regression tests and isolated Docker environment exist | Prospective authorized evaluation has not run | Execute frozen protocol, independently reproduce evidence and obtain Phase 1 disposition. | Approve final findings and limitations separately from production activation. |

## Audit verification and limits

Documentation checks cover local evidence links, referenced code presence,
recommendation structure, pilot arithmetic and `git diff --check`. Runtime tests
are not rerun because no implementation files changed. The audit preserves all
existing uncommitted work. No photographs were opened or collected, no results
were fabricated, and no production code, schema, APIs, migrations, flags or
deployment configuration changed. No commit, push, merge or deployment occurred.
