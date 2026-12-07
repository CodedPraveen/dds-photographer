# Phase 1 reporting progress

**Status — Evaluation Only, Partially Implemented. Phase 1 remains blocked by
missing authorized calibration and evaluation cohorts.** No recognition-quality
results were generated in this task.

## Files changed

- `accuracy_gallery.py` adds accounting, condition reports, reference pair
  classification, reproducibility metadata and input-change detection.
- `reporting.py` contains focused aggregate classification, denominator and
  provenance helpers.
- `tests/test_accuracy_gallery.py` adapts the existing mocked CLI test to the
  additional dataset inventory read, preserving its prior assertions.
- `tests/test_reporting.py` adds 12 synthetic reporting cases.
- `PHASE_1_REPORTING_PROGRESS.md` records this change and its limits.

All changes stay within the evaluation package. Earlier uncommitted work was
preserved. No production flags, schemas, APIs, algorithms, thresholds, deployment
settings or migrations changed.

## Report interpretation

`samples` at the top level reports total manifest rows, eligible, excluded,
processed, failed and skipped counts, with exclusion reasons. Each split reports
its processed/failed/successful counts and primary failure reasons. Failed is a
subset of processed. Total equals eligible plus excluded. Excluded rows are never
opened or inferred. This evaluator attempts every validated eligible sample, so
skipped is zero and skipped reasons are empty on a completed run. Invalid
annotations fail preflight before model initialization and remain readiness
errors. Fatal isolation/runtime/I/O errors abort the run; they do not create a
successful partial report.

A failed sample has a scan failure, annotation association failure, or at least
one missing matched embedding. A partial media embedding failure can still
supply scores from its valid faces. The primary sample reason prioritizes scan
failure, then missing embeddings, then annotation failure. Existing scan counters
retain additional detector, per-face and association detail. Zero-face media
with a reviewed empty annotation set can be a successful processed sample.

`pair_accounting` reports annotated potential, scored and unscored genuine and
impostor pairs. FAR uses scored impostor pairs; TAR and FRR use scored genuine
pairs. The same class counts define the ROC/AUC population and every threshold
sweep/operating point. Unscored pairs are not counted as successful verification.
Existing numerical FAR/FRR/TAR, ROC/AUC, threshold selection and retrieval
calculations remain unchanged. Failed probes and relevant failed media remain
in end-to-end retrieval denominators.

`retrieval_denominators` and `reference_retrieval_denominators` identify enrolled
query counts for rank-1 and macro recall and each query's relevant-media count.
Existing correct/incorrect/missed media fields are counts across query/media
relationships. `unenrolled_with_matches` is a count among unenrolled queries.

`reference_classification` reports face-pair TP/FP/FN/TN and empirical precision,
recall and F1 at the unchanged experimental reference threshold. Precision is
TP/(TP+FP); recall is TP/genuine; F1 is 2TP/(2TP+FP+FN). The report includes these
exact denominators. When either pair class is missing all three additional rates
are null. With both classes present, precision is null when nothing is accepted,
and F1 is zero when genuine examples exist but none are correctly accepted.
These are pair-level empirical rates, not population reliability estimates.
Statistical sufficiency is always reported as `not_established`.

## Conditions

Available labels are used verbatim without inferred lighting, pose, blur or
resolution tags. Each tag reports processed/failed images separately for probe
and media roles. Pair outcomes are explicitly conditioned on probe tags against
all media in that probe's gallery. A media-only tag has image outcomes but no
probe-conditioned comparison metrics. This scope avoids silently changing the
candidate gallery for a query. Tags can overlap, so their counts must not be
summed as disjoint groups. Subjects and media IDs are omitted from new output.

Repeat `--expected-condition TAG` to request coverage reporting. Missing expected
tags and untagged sample counts by role are explicit. An absent or one-class
comparison group is labelled `insufficient_pair_classes`. Groups with both
classes are `empirical_only`; no sample-size sufficiency is implied. Existing
one-class FAR/TAR behavior is retained for compatibility, while AUC and the new
classification rates remain unavailable where unsupported.

## Reproducibility

Reports include a schema version, random run ID, UTC start timestamp, Python and
platform details, installed NumPy/OpenCV/FastAPI versions, model IDs/versions and
artifact hashes, model-manifest hash, exact input manifest and eligible-image
hashes, locked dependency file hash, and evaluation Python source fingerprints.
Configuration records FAR targets, retrieval K, IoU, expected tags, experimental
threshold, inclusive comparison rule and existing detector/preprocessing setup.
The manifest fingerprint covers excluded rows too. Source fingerprints identify
uncommitted evaluator changes independently of Git history.

Retain the exact manifest, inputs, model files, lock, source and container image
identity privately with the report. Model artifacts are verified at engine
startup. Manifest and eligible image hashes are checked again before emitting
output, and changes abort reporting. Read-only private mounts remain required.
Timestamps/run IDs naturally differ across runs. No paths, names, contact fields
or face embeddings are added to report metadata. Condition tags must remain
pseudonymous and free of personal details as required by the collection guide.

## Verification

Host command from the repository root

```sh
python -m pytest -q -rs -p no:cacheprovider ai-service/evaluation/tests
python -m compileall -q ai-service/evaluation
git diff --check
```

Final host suite — 251 passed, zero failed, 25 skipped. Skips require isolated
Docker, Linux symlink semantics or a disposable PostgreSQL database. Compilation
and diff checks passed. Docker suite — 276 passed, zero failed, zero skipped,
including existing PostgreSQL modules and new reporting tests. Both full suites
emitted the existing Starlette HTTPX TestClient deprecation warning.

Built `dds-face-eval:reporting` from the current evaluation Dockerfile. The final
Docker run mounted the current evaluation directory read-only and used the
PGVECTOR_EVALUATION.md disposable database setup with no published ports,
loopback-only shared network namespace, non-root evaluator, dropped capabilities,
read-only root, no-new-privileges and bounded tmpfs. The disposable database was
removed afterward. Tests use synthetic pixels and controlled model responses.

New cases cover detection and embedding failures, failed probes retained in
retrieval, missing annotations rejected before engine startup, excluded absent
files, empty cohorts, incomplete condition tags, missing expected conditions,
missing pair classes, zero denominators, provenance and input-change rejection.
Existing metric assertions still pass with identical input scores.

## Remaining gaps

Authorized adult cohort files, verified subject/capture lineage and reviewed
annotations are still absent. Reliable calibration and real baseline/condition
results remain blocked. Approved sample-size/quality targets, uncertainty methods,
confidence intervals and independent review remain pending. Condition reports
currently describe probe-conditioned pair verification and role-level image
outcomes; condition-specific retrieval and media-conditioned verification can
be planned separately if required by the approved statistical protocol.

No Phase 1 completion or production suitability claim follows from these tests.
`FACE_SEARCH_ENABLED=false` remains mandatory.
