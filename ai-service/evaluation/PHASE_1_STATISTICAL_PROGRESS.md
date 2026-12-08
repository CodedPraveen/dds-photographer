# Phase 1 statistical progress

**Status — Evaluation Only, Partially Implemented. Phase 1 is incomplete.**

## Files changed

- `accuracy_gallery.py` accumulates per-query metric contributions and attaches
  aggregate and condition-level uncertainty output. Existing point calculations,
  reference threshold, calibration behavior and strict preflight are preserved.
- `uncertainty.py` adds deterministic probe-subject cluster percentile bootstrap
  intervals, validated configuration, sample counts, statuses and warnings.
- `tests/test_uncertainty.py` adds 20 synthetic method/regression cases.
- `PHASE_1_STATISTICAL_METHODOLOGY.md` proposes interpretation and acceptance
  decisions, including sampling units, dependence and unsupported inference.
- `PHASE_1_STATISTICAL_PROGRESS.md` records verification and remaining gaps.

Initial Git status was clean on `face-persistence`. Changes remain uncommitted
as required by this task. No production code, APIs, schema, migrations, feature
flags or deployment settings changed. No real photographs were introduced.
No dependency was added; the implementation uses existing NumPy.

## Implemented behavior

Intervals are available for the unchanged reference-threshold FAR/TAR/FRR,
precision and F1, plus unthresholded rank-1 and macro recall at configured K,
when supported by the observed subject clusters. Point estimates remain the
original pooled face-pair or macro-probe estimators. Resampling whole probe
subjects preserves repeated probes within each subject. Gallery and threshold
are held fixed. No output exposes subject IDs or embeddings.

Defaults are nominal 95% confidence, 2,000 replicates and seed 417, recorded in
each uncertainty section. `valid_with_uncertainty` means exploratory conditional
interval availability under the documented assumptions. Statistical sufficiency
always remains `not_established`. No production accuracy target or reliable
sample-size cutoff was selected.

Missing/zero denominators and incomplete pair classes, insufficient subject
clusters, invariant resamples, undefined resamples and unsupported metrics have
separate statuses. Zero/all events cannot yield a spurious zero-width CI.
Unscored comparisons prompt a warning and retain existing failure denominators.
AUC and calibrated operating-point uncertainty are explicitly unsupported.

## Verification performed

From repository root

```sh
python -m pytest -q -rs -p no:cacheprovider ai-service/evaluation/tests
python -m compileall -q ai-service/evaluation
git diff --check
```

Host — 271 passed, zero failed, 25 skipped. The skips require isolated Docker,
Linux symlink semantics or a disposable evaluation database. Python compilation
and diff checks passed. Existing point-metric regression assertions passed.
One floating-point equality test was corrected to use approximate comparison
because direct FN/n and existing 1-TAR differ by rounding; no estimator changed.

Docker — built `dds-face-eval:statistics` from the evaluation Dockerfile and ran
its packaged full suite with the pinned pgvector image and existing disposable
marked `dds_face_evaluation`/`ai_private` setup. Result — 296 passed, zero failed,
zero skipped. Both full suites emitted the existing Starlette HTTPX TestClient
deprecation warning. The evaluator used a shared loopback-only network namespace,
no published ports, read-only root, dropped capabilities, no-new-privileges,
non-root user and bounded tmpfs. The disposable database was removed afterward.

Tests cover reproducible percentiles, subject clustering of repeated probes,
small samples, zero events, all-event/all-failure outcomes, empty and incomplete
cohorts, undefined resample denominators, unsupported metrics, invalid confidence,
replicate/seed controls and invalid contributions. Integration tests compare new
estimates against unchanged FAR/FRR/precision/F1 and retrieval outputs.

## Remaining gaps and approval decisions

No authorized real calibration/evaluation data is available. Actual subject
independence, capture lineage, annotation quality and condition coverage remain
unverified. Authorized adult data and strict independent cohort readiness remain
prerequisites for real evaluation.

Human review must approve the target population, fixed-gallery interpretation,
cluster unit, confidence/method, independent cohort sizes, acceptable widths,
quality/risk limits, multiplicity and boundary-event policy. Coverage validation
under realistic sampling designs is pending. Two contributing clusters permits
computation only and proves no reliability. With few clusters even an available
percentile interval can have poor coverage.

Gallery-side uncertainty, AUC/ROC bands, calibration selection uncertainty,
thresholded retrieval uncertainty and image-failure intervals remain unsupported.
No claim is made about generalization to new galleries or production operation.
The methodology proposal records these limitations and required decisions.
`FACE_SEARCH_ENABLED=false` remains mandatory. No commits, pushes, merges or
deployments were performed.
