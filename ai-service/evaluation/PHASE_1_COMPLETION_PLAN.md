# Phase 1 — Recognition Evaluation Completion Plan

Prepared 2026-12-07 against the current `face-persistence` working tree.
**Status — Partially Implemented, Evaluation Only. Authorized-data validation
is blocked.** This plan implements the planning task for Phase 1 of the
[official product roadmap](../../docs/ai/FACE_SEARCH_ROADMAP.md). Historical
PHASE1_REPORT.md describes model-adapter work, not completion of this product phase.

## Completed framework and evidence

| Capability | Current evidence and limit |
| --- | --- |
| Pinned YuNet/OpenCV/SFace inference, alignment and validated 128-dimensional embeddings | `models.json`, `yunet.py`, `sface.py`, `engine.py`; models approved for evaluation, `production_authorized` false |
| Authorized PNG inventory, SHA-256 and dimensions | `dataset.py`, `dataset_readiness.py`; preparation leaves annotations and assignments for manual review |
| Per-face annotations and detection association | `accuracy_annotations.py`; counts, boxes, IoU, missing/ambiguous/duplicate detection checks |
| Independent cohort intake | `dataset_intake.py`; separate strict reports and combined declared subject/capture/hash separation |
| Gallery-scoped genuine/impostor and retrieval calculations | `accuracy_gallery.py`; actual comparisons require usable embeddings |
| FAR, TAR, FRR, ROC/AUC and calibration operating points | Existing evaluator; smoke runs cannot apply selected calibration thresholds |
| Isolated persistence, migration and negative-path regression coverage | `PGVECTOR_EVALUATION.md`, persistence/search tests; disposable evaluation database only |

Latest recorded verification is 239 host tests passed with 25 prerequisite
skips, 264 Docker tests passed with zero skips, and 25 focused PostgreSQL tests
passed. These counts come from the independent intake update in
[the progress report](MILESTONES_7_8_9_PROGRESS.md). They are historical local
test evidence, not new runs or recognition-quality evidence for this plan.

## Exact remaining gaps

1. Both authorized cohort manifests and images are absent. The separate intake
   reports and `dataset_intake_status.json` have zero images, faces, identities,
   captures, probes, media and pairs. Declared identity separation is unverified.
2. Actual participant authorization, adult status, source lineage and reviewed
   subject-to-face associations require private curator evidence. A manifest
   authorization string or pseudonymous ID cannot establish these facts.
3. No real baseline, reliable calibrated threshold or held-out accuracy result
   exists. Synthetic gallery reports cannot close this gap.
4. Sample-size rationale, acceptable FAR/FRR/TAR and retrieval criteria,
   uncertainty bounds and condition-specific limits have no approved numeric
   targets. Statistical sufficiency must be reviewed separately from readiness.
5. The runner needs evaluation-only reporting work for uncertainty and explicit
   precision/F1 where applicable, and clearer denominator reconciliation between
   annotated potential pairs and successfully scored pairs. Detection or embedding
   failures must remain visible in end-to-end outcomes.
6. Existing condition tags produce coverage counts. They do not yet constitute
   condition-specific accuracy/uncertainty reports. Authorized difficult-image
   runs and their review remain outstanding.
7. A frozen, reviewable evaluation bundle must include runtime versions, image
   and model hashes, preprocessing/detector configuration, command arguments,
   exclusion/failure accounting and calibration selection evidence. Current
   output records several of these fields but does not package all evidence.
8. Existing negative-path tests need an explicit evidence matrix for each
   robustness/security requirement. Live outage, resource/load, log/privacy and
   failure-recovery scenarios must be marked untested where no applicable
   execution evidence exists. Suite success alone cannot close every scenario.
9. Independent review, model/dataset provenance review and owner acceptance of
   the findings are pending. Production licensing and activation remain separate
   gates even after Phase 1 closes.

Older Milestone 7–9 reports still contain Docker/PostgreSQL-pending snapshots.
The later intake update and PGVECTOR_EVALUATION.md record successful isolated
verification. Preserve those older reports as history when assembling the final
evidence bundle and explicitly identify the latest run used.

## Authorized dataset requirements

Maintain two private, access-controlled roots outside Git. Use only explicitly
authorized adult participant photographs for recognition-quality claims.
Synthetic fixtures remain suitable for implementation tests. No public-photo
collection or visitor-record reuse is part of this workflow.

| Requirement | Calibration cohort | Held-out evaluation cohort |
| --- | --- | --- |
| Purpose | Select candidate thresholds | Measure frozen choices on unseen identities |
| Eligible labels | `split: calibration` | `split: evaluation` |
| Identities | Multiple adults with verified associations | Entirely different adults |
| Probe | Exactly one manually annotated face per query image | Same rule |
| Media | Eligible gallery images with every counted face annotated | Same rule |
| Captures | Independent probe and media source captures | Same rule, plus no capture shared with calibration |
| Pair coverage | Both genuine and impostor comparisons inside the probe's gallery | Same rule |
| Authorization | Explicit non-production evaluation permission for every depicted person | Same rule |

Use the existing root metadata `dataset_id`,
`dataset_type: authorized_non_production`, `authorization: authorized` and `cases`.
Keep the prepared hashes/dimensions, pseudonymous paths/case IDs, reviewed face
counts, `annotations_verified: true`, per-face subject and `[x,y,width,height]`
boxes. Keep the required `synthetic-` gallery/media ID prefixes even for
authorized photographs. They are evaluation namespace requirements.

One person retains one subject ID across the private inventory. A subject ID
must recur within a cohort to form genuine pairs and must never occur in the
other cohort. Every crop, re-encode and export retains its original capture ID.
Strict checks reject cross-cohort identities/captures/hashes, duplicate eligible
image hashes, probe/media capture reuse and duplicate scoped media IDs. Manual
lineage review must also catch transformed copies with different hashes.

A genuine comparison matches a probe subject to the same subject in media in
its gallery. An impostor comparison uses a different subject in that gallery.
Different galleries do not supply comparison pairs for each other. Include
unenrolled probes and multiple galleries in the reviewed protocol to exercise
no-match and isolation behavior without replacing either required pair class.

### Structural minimum and a proposed collection pilot

The validator can accept two identities, one single-face probe and one two-face
media image per cohort, with independent captures. Across cohorts this is four
distinct adults, four images, four source captures and six annotated faces,
giving one genuine and one impostor potential pair per cohort. This is only a
structural example. It provides no credible performance or calibration claim.

For a straightforward single-person-image inventory, use at least two adults,
one probe and one independent media image for each adult per cohort. That gives
four images/captures and two genuine plus two impostor potential comparisons
per cohort, eight images/captures across four distinct adults overall.

A **proposed collection pilot, requiring review**, is 20 adults per cohort,
with one probe and two independent single-face media captures per adult. Across
two identity-disjoint cohorts that is 40 adults and 120 images/source captures.
In one gallery per cohort it supplies 40 genuine and 760 impostor potential
comparisons per cohort if every face is successfully processed. These are
inventory calculations, not measured results or independent statistical trials.
Pairs sharing subjects or source images are correlated.

This pilot is a practical starting point for debugging and estimating failure
rates. It is not an approved minimum for reliable low-FAR claims. There is no
defensible universal meaningful-evaluation minimum in the current records.
Before final collection, the reviewer must specify the target claim, number of
independent participants/captures, confidence method, precision and condition
coverage, then approve or increase the inventory accordingly. Record this
decision before examining held-out scores. Do not claim sufficiency from raw
pair counts or a zero observed error rate.

The eventual dataset must cover low resolution, blur, poor lighting, non-frontal
pose, partial occlusion, multiple faces and no-face media. Declare conditions
consistently and retain enough independent samples for each approved analysis.
Exact counts by condition remain a decision needed. Invalid/unsupported inputs
belong in synthetic negative tests because strict readiness rejects them before
inference. All people in a multi-face photograph must meet the authorization
and adult requirements and belong to the same cohort.

## Collection, review and freeze process

1. Assign a curator and independent annotation reviewer. Approve evaluation
   purpose, private access, retention/deletion and withdrawal handling. Record
   adult eligibility and explicit authorization separately from biometric files.
   Gallery-entry consent, contact fields and gallery access are insufficient.
2. Approve the statistical protocol and condition inventory. Assign each person
   to exactly one cohort before collecting or selecting images. Reserve any
   separate test set outside these manifests and do not use it for tuning.
3. Capture or accept independently sourced authorized images. Inventory source
   lineage and derivatives privately. Exclude minors, unclear authorization,
   uncertain associations and withdrawn inputs before mounting files.
4. Stage final oriented supported PNGs, pseudonymous filenames and no unnecessary
   identifying metadata. Existing limits are 25 MiB, 4,096 pixels per edge and
   four million pixels. Run existing preparation separately for each cohort.
5. Annotate the exact original-pixel image, review every box/subject association
   and count, set role/split/gallery/media/capture IDs and conditions, and only
   then mark accepted rows eligible and verified. Keep permitted exclusions
   with existing reason codes. Follow the [collection guide](DATASET_READINESS.md).
6. Run the existing `evaluation.dataset_intake` command over both reviewed
   manifests. Require both strict reports and the combined result to pass.
   Resolve errors at their source and repeat review. Never relabel an identity
   or derivative merely to bypass separation checks.
7. Assemble the existing runner's combined manifest under a common private
   read-only root, retaining IDs, hashes and unique case IDs. Recheck relative
   paths, run strict `dataset_readiness check`, and freeze its exact bytes.
   Intake accepts separate manifests; `accuracy_gallery` still expects this
   combined manifest. Keep both cohort reports and the combined fingerprint.
8. In the isolated evaluator, select thresholds from calibration only. Freeze
   selection and configuration before reviewing held-out results. The current
   runner calculates both splits in one invocation, so the review procedure
   must enforce this boundary; do not tune from its evaluation outputs.
9. Run and review the held-out evaluation and robustness protocol. If the
   protocol or model changes after held-out review, record the deviation and
   obtain a fresh held-out cohort where required to avoid tuning leakage.
10. Archive the restricted evidence bundle, independently review conclusions,
    and execute the approved retention/withdrawal policy. Publish only approved
    aggregate findings. Do not upload photographs, labels, scores linked to
    identities or permission records to Git or external services.

## Measurable completion gates

These gates define evidence required for closure. Numeric recognition-quality
limits remain **Decision Needed** and require owner/reviewer approval before a
pass/fail performance conclusion is possible.

| Gate | Required measurable evidence |
| --- | --- |
| Authorization | Every eligible depicted person has verified adult eligibility and purpose-specific permission; zero unresolved associations or unauthorized eligible images |
| Annotation | Every eligible image has reviewed dimensions/counts and one valid annotation per counted face; zero unresolved annotation ambiguities |
| Readiness | Calibration, evaluation and combined reports ready; zero strict errors; all approved condition quotas met; model/manifest/image fingerprints retained |
| Independence | Zero shared declared subjects/captures/hashes across cohorts; zero probe/media source-capture reuse; signed-off private lineage review |
| Statistical protocol | Approved target FAR, minimum TAR or maximum FRR, retrieval targets, confidence level/method and sample-size rationale recorded with exact values before held-out review |
| Calibration | Genuine and impostor scored denominators meet approved protocol; reproducible selection rule and candidate sweep; frozen threshold with cohort/model/configuration fingerprints; no evaluation-based selection |
| Baseline | Held-out metrics and uncertainty satisfy approved limits, or are explicitly reported as failing; detection/embedding exclusions and successful-score denominators reconciled to input counts |
| Robustness | Every required condition has an executed report or explicit blocker; approved per-condition performance limits met; no silent removal of failed queries |
| Security/reliability | Required scope, credential refusal, invalid input, persistence rollback/cleanup and failure scenarios execute successfully; zero unexplained failures or required integration skips |
| Reproducibility | Repeat run on frozen inputs reproduces counts and decisions; document numeric tolerance where applicable; retain runtime/image/model versions, command and exit status |
| Review | Independent reviewer signs off evidence/limitations; owner records Phase 1 disposition. Failure to meet a gate keeps completion blocked or requires an explicit reviewed revision |

Phase 1 closure does not approve production indexing, schemas, APIs, selfie
collection or activation. Keep `FACE_SEARCH_ENABLED=false`.

## Tests and final reports required

| Evidence | Existing base and required completion work |
| --- | --- |
| Dataset tests | `test_dataset_readiness.py`, `test_dataset_intake.py`, `test_accuracy_gallery.py`; preserve overlap, authorization, duplicate, checksum, box, missing-role and pair-class rejection |
| Metric tests | Existing deterministic ties/AUC/threshold and frozen-calibration tests; add focused tests for new precision/F1, uncertainty, denominator and condition reports, including undefined metrics and empty/failed groups |
| Inference/robustness | `test_engine.py`, `test_real_models.py`, annotation tests; add authorized condition-run evidence separately from synthetic model responses |
| Isolation/security | `test_harness.py`, `test_api.py`, `test_remediation.py`, gallery tests; map exact tests and remaining scenarios to the acceptance matrix |
| Persistence | `test_postgres_persistence.py`, `test_gallery_search_postgres.py`; run migrations and lifecycle/rollback tests in the documented disposable marked `ai_private` environment |
| Regression | Full host and Docker suites, exact pass/fail/skip reasons, Python compilation and `git diff --check`; required Docker/database tests must execute before closure |
| Intake bundle | Separate readiness JSON, combined status, reviewed combined manifest/checksum, condition inventory, exclusions and private provenance references |
| Baseline report | Input/face/identity/capture/probe/media totals, potential/scored genuine/impostor pairs, failures, FAR/TAR/FRR, ROC/AUC, retrieval and applicable precision/recall/F1 with denominators and uncertainty |
| Calibration report | Calibration-only distributions, comparison rule, sweep/selection, FAR trade-offs, sample-size limitations, frozen threshold/configuration and held-out application |
| Robustness/security report | Per-condition counts/outcomes/uncertainty, no-face/multi-face/ambiguity behavior, isolation and failure evidence, remaining exclusions and limitations |
| Closure report | Reproduction instructions, deviations, independent review, all gates and unresolved items, owner disposition; no claim of production readiness |

Use the existing commands in [DATASET_READINESS.md](DATASET_READINESS.md) and
[PGVECTOR_EVALUATION.md](PGVECTOR_EVALUATION.md). Preserve their isolated Docker
flags, read-only datasets, unprivileged evaluator and no production credentials.
The evaluator's strict preflight must continue to run before model initialization.

## Recommended next implementation task

Implement an evaluation-only reporting extension to `accuracy_gallery.py` that
reconciles annotated and successfully scored pairs, records all failure
denominators, reports condition-specific outcomes and applicable precision/F1,
and packages reproducibility metadata. Define and review the uncertainty method
before implementing its calculation. Test with deterministic synthetic fixtures;
leave real results unavailable until authorized cohorts pass readiness.

In parallel with that work, obtain owner/reviewer decisions on the statistical
protocol and recruit the authorized adult cohorts. Dataset acquisition and review
are the critical path. This plan does not authorize collecting data without the
explicit permissions described above or automatically start another phase.

Only this planning document was created for the current task. No evaluation run,
new test result, dataset, threshold or architecture decision is introduced here.
