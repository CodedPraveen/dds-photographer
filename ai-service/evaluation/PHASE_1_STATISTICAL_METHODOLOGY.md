# Phase 1 statistical methodology proposal

**Status — Evaluation Only. Method and acceptance policy require human review.**
This document proposes statistical interpretation for the existing evaluator.
Exploratory code is implemented without approving any production quality target.
Phase 1 remains incomplete. Keep `FACE_SEARCH_ENABLED=false`.

## Estimands and sampling units

| Metric | Current estimator and observation unit | Dependence and scope |
| --- | --- | --- |
| FAR | Accepted scored impostor face comparisons / scored impostor comparisons | Comparisons reuse probe subjects and gallery faces |
| TAR | Accepted scored genuine face comparisons / scored genuine comparisons | Repeated captures of one subject are correlated |
| FRR | 1 minus TAR on the same scored genuine population | Excludes unscored comparisons; inspect processing failures separately |
| Precision | True accepted face pairs / all accepted face pairs | Depends on the evaluator's genuine/impostor composition and threshold |
| F1 | 2TP / (2TP + FP + FN) across scored face pairs | Ratio of correlated counts; no independent binomial interpretation |
| Rank-1 | Mean hit indicator over enrolled probe queries | Multiple probes from one person form a subject cluster |
| Macro recall at K | Mean per-probe fraction of relevant media in its top K, over enrolled probes | Fractional query outcomes, correlated within subject |
| ROC/AUC | Score-distribution ranking across genuine and impostor pairs | Reuses both sides of comparisons; joint dependence matters |
| Processing failure count | Images with at least one recorded primary failure | Counts only; faces within an image and captures within subjects may correlate |
| Correct/incorrect/missed media | Query-media relationship counts | Shared media and repeated queries; no CI added to these counts |

The implemented resampling unit is the **probe subject**. All queries from one
subject, across galleries and conditions, are resampled together. Raw subject
labels remain in memory only for aggregation. They are absent from uncertainty
output. The effective subject count is reported separately from pair counts.
No claim of independent pair trials is made.

Whole-subject resampling preserves repeated-measure dependence within subjects.
Crossed dependence from shared gallery items requires restricting interpretation
to the fixed gallery or developing a broader design. Sources describe subject
resampling and this limitation. [Hmisc repeated-measure bootstrap](https://search.r-project.org/CRAN/refmans/Hmisc/html/rm.boot.html),
[lmmresample crossed-effects warning](https://cran.r-project.org/web/packages/lmmresample/refman/lmmresample.html).

## Implemented exploratory intervals

For each query, accumulate numerator/denominator contributions at the unchanged
experimental reference threshold, plus unthresholded rank-1 and macro recall.
Sum these within probe subject. Draw the observed number of subject clusters
with replacement, carrying every contribution from each selected subject. Each
replicate recomputes the pooled ratio of summed contributions. It preserves the
existing pair-weighted estimators and probe-weighted macro retrieval estimators.
It does not silently replace them with equally weighted subject means.

Defaults are a nominal 95% two-sided percentile interval, 2,000 replicates and
seed 417. Endpoints use NumPy's default linear quantile interpolation at 2.5%
and 97.5%. The report records method, confidence, repetitions, seed, contributing
subjects, point estimates and numerator/denominator totals. These are exploratory
reporting settings, with no implication of approved reliability. Configuration
validation requires confidence in (0,1), 100–10,000 integer replicates and a
nonnegative 32-bit integer seed. These are computational safeguards.

Percentile bootstrap constructs intervals from quantiles of replicate estimates.
Its finite-sample behavior requires review, especially with few clusters.
[Bootstrap procedure](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.bootstrap.html),
[small-sample limitations](https://pmc.ncbi.nlm.nih.gov/articles/PMC4784504/).

The interval is conditional on the observed fixed gallery, frozen model,
processing pipeline, reference threshold and query-subject sampling design.
Subjects must be independent sampling clusters for that interpretation. If a
claimed population requires new galleries, related participants or additional
capture-session clustering, this method does not supply that population's CI.
No uncertainty from model fitting, annotation error, gallery sampling or
calibration threshold selection is included. Subject independence is an explicit
unverified assumption, not established by readiness validation.

Both pair classes must exist to report precision/F1 uncertainty, consistent with
existing classification reporting. FAR and TAR/FRR can have different class-specific
denominators. Failed queries remain in retrieval. Unscored comparisons stay
outside verification intervals and produce a failure-denominator warning.
Condition intervals use only probes explicitly carrying that tag against all
same-gallery media. Media-only condition tags cannot supply query resampling
units. Overlapping tags are correlated; no simultaneous coverage is promised.

## Status meanings and boundaries

| Output status | Meaning and required handling |
| --- | --- |
| missing_or_incomplete_cohort | No records, zero required denominator, or missing pair class for precision/F1; interval unavailable |
| insufficient_sample_size | Fewer than two contributing subjects; between-subject variation cannot be estimated |
| insufficient_variation | Replicate estimates are invariant, including zero events and all failures/successes; interval withheld |
| incomplete_resamples | Some bootstrap replicates have a zero denominator; all endpoints withheld rather than silently discarding replicates |
| unsupported_metric | AUC and calibration operating-point uncertainty have no implementation under this method |
| valid_with_uncertainty | Point estimate and exploratory conditional interval are available under stated assumptions |

Two clusters is only a mathematical computability check. It is not a sample-size
recommendation. Every report retains `statistical_sufficiency: not_established`
and warns that approved sample-size/width targets are absent. A small computable
sample must still be reviewed. Missing annotations or invalid cohorts continue
to fail strict readiness before model initialization; no CI bypass exists.

A bootstrap made entirely of zero observed events cannot establish an unseen
rare-event bound. This implementation withholds degenerate intervals instead
of emitting a misleading [0,0] confidence claim. The same applies to all-event
or invariant fractional outcomes. No independent-binomial interval is applied
to dependent face pairs. Acquire additional independent evidence and review the
sampling design before choosing a boundary-event method.

AUC/ROC uncertainty, calibrated-threshold application uncertainty, threshold-sweep
bands, thresholded retrieval intervals and image-failure intervals remain
unsupported. Existing point estimates remain available under their existing
rules. Calibration selection uses calibration identities only. The current
reference-threshold intervals do not quantify threshold optimization uncertainty
and must not be copied onto selected operating points.

## Proposed acceptance criteria requiring human approval

- Approve the target population and estimand, whether inference conditions on
  a fixed gallery, and the independent sampling/cluster unit before collection.
- Approve cohort sizes in independent adults, captures, galleries and conditions,
  with a sample-size rationale tied to desired precision and risk. Raw pair
  expansion cannot substitute for independent participants.
- Approve nominal confidence, acceptable interval widths, performance limits
  and which confidence bound determines a pass. No numeric accuracy, FAR,
  TAR/FRR, precision/F1 or retrieval target is selected by this proposal.
- Approve handling of all-zero/all-event cohorts, failures, undefined resamples,
  incomplete conditions and excluded samples. Preserve all failure counts.
- Approve percentile vs alternative cluster methodology and verify its coverage
  on suitable simulation designs before decision-grade use. Synthetic method
  tests are not real recognition performance evidence.
- Freeze calibration policy and threshold before held-out review. Decide whether
  nested calibration/subject resampling or a new held-out cohort is required
  after tuning. Review media-side and cross-gallery dependence explicitly.
- Approve multiplicity handling for many metrics/conditions and any demographic
  evaluation protocol without collecting unnecessary identifying information.
- Require authorized adult cohorts, strict readiness and cross-cohort separation,
  reviewed annotations, reproducible evidence and independent reviewer sign-off.
  An unavailable interval cannot pass a gate requiring an uncertainty bound.

The owner and independent statistical/evaluation reviewer must record these
choices and their scope. Privacy/model provenance review and production
implementation/activation approval remain separate. No Phase 1 completion claim
follows from passing code tests.
