# Phase 1 calibration and held-out isolation progress

**Status — Evaluation Only, Partially Implemented. Phase 1 remains incomplete.**
No authorized images were used, no approval was issued, and no statistical
acceptance target was selected in this task.

## Changed files

- `staged_evaluation.py` adds calibration, draft-freeze and held-out commands.
- `accuracy_gallery.py` restricts the legacy combined CLI to synthetic diagnostics.
  Earlier uncommitted statistical improvements are preserved.
- `tests/test_staged_evaluation.py` adds 16 synthetic workflow/enforcement cases.
- `tests/test_accuracy_gallery.py` supplies explicit synthetic metadata in the
  existing mocked combined-runner test, preserving metric assertions.
- `PHASE_1_ISOLATION_PROGRESS.md` documents the new contract and limitations.

No production files, API boundaries, feature flags, Prisma schema, migrations,
deployment settings or dependencies changed. Work remains uncommitted.

## Access architecture

`python -m evaluation.staged_evaluation` has three separate commands.

| Command | Reads | Emits |
| --- | --- | --- |
| `calibrate` | Calibration manifest and its eligible images; pinned models and evaluator source/runtime metadata | Calibration-only report, selected empirical operating points and private separation inventory |
| `draft-freeze` | Calibration report plus an opaque evaluation ID and manifest SHA-256 supplied as text | Versioned, timestamped freeze draft with `approval.status: unapproved` and empty approver/evidence fields |
| `evaluate` | Approved pinned freeze first; evaluation manifest/images only after approval verification | Held-out counts, failures, retrieval and fixed-threshold verification/classification results |

Calibration accepts one cohort root and no held-out path argument. A metadata-only
split guard rejects eligible rows from any other split before the existing
loader can open images. Full existing strict readiness then validates every
eligible calibration input. The calibration readiness output contains only its
calibration split and image checksums. Shared report helpers hash evaluator
source and model/dependency metadata without discovering datasets or walking
another image root.

The dataset custodian supplies the final manifest fingerprint and dataset ID to
the freeze-drafting stage. Calibration itself receives neither. Drafting uses
these strings without opening the held-out manifest or images. Custodian
annotation, permission checks and fingerprinting remain separate authorized
preparation work. No pre-freeze held-out recognition inference is needed.

Use separate read-only mounts and custodianship. Calibration containers should
mount only their calibration root. Final containers should mount only the final
root and frozen artifact. The existing isolated-container controls still apply.
A caller with arbitrary filesystem access remains responsible for keeping roots
and private reports inaccessible to the calibration operator.

## Frozen artifact and approval enforcement

The version-1 freeze binds

- Model IDs, versions and expected artifact hashes from the calibration runtime.
- Python/platform and installed dependency versions, lock hash, model-manifest
  hash and all evaluator Python source fingerprints.
- FAR targets chosen by the operator, retrieval K, IoU, expected conditions,
  inclusive comparator, exact selection rule and selected threshold per target.
  Null retains the existing reject-all meaning.
- Calibration dataset ID/type, manifest hash, image fingerprints and hashed
  subject/capture separation inventory, plus exact calibration-report hash.
- Evaluation dataset ID and exact manifest hash. That manifest binds image paths,
  checksums, labels, conditions, eligibility and all other manifest metadata.
- Artifact version, creation timestamp, approval state, approver reference,
  timezone-aware approval timestamp and private approval-evidence reference.

Draft generation cannot grant approval. There is no auto-approve command.
A human reviewer must review the report, configuration, cohort/provenance and
scope, then complete approval fields under the agreed custody procedure. Keep
approval evidence private and use a pseudonymous accountable reviewer reference.
Record the final approved file's exact byte SHA-256 independently of the file.

Held-out execution requires `--approved-freeze-sha256` from that independent
approval record. A digest supplied beside a mutable artifact without trusted
custody cannot establish approval. The CLI verifies the pinned bytes, version,
explicit approved state, nonempty approver/evidence, timestamps, supported
configuration and threshold/fingerprint shapes before reading the dataset or
constructing the engine. Missing approval, missing artifact or altered bytes fail.
It then verifies the evaluation manifest fingerprint and current runtime/model
metadata against the freeze, followed by strict evaluation-only readiness and
matching dataset identity. No runtime configuration override is accepted.

Cross-cohort subject, capture and eligible-image fingerprint intersections are
rejected using the calibration inventory sealed in the approved freeze. Within
cohort validation continues using the unchanged strict rules. Physical identity,
permission, adult eligibility and transformed-copy lineage still require manual
review. Hashes of pseudonymous labels are private linkage data, not anonymization.

The engine verifies actual model artifacts on startup. Input manifest/images
are rehashed before result emission; freeze bytes are checked again. Output
includes freeze, dataset, source/model/runtime fingerprints. Calibration images
and the calibration report are not mounted during final assessment; the human
approval and trusted digest attest to the frozen calibration evidence. Their
contents cannot be independently re-audited by the final command alone.

## Example workflow

These are argument templates for the existing isolated Docker wrapper in
[PGVECTOR_EVALUATION.md](PGVECTOR_EVALUATION.md). Choose actual FAR targets only
through the human-approved protocol. The variables below are supplied privately
by the operator; no target or approval value is provided here.

```sh
# Calibration container mounts only calibration images.
run_eval python -m evaluation.staged_evaluation calibrate /calibration/manifest.json /calibration --far "$CALIBRATION_FAR_TARGET" > calibration-report.json

# Drafting reads no evaluation images or manifest.
run_eval python -m evaluation.staged_evaluation draft-freeze /reports/calibration-report.json --evaluation-id "$EVALUATION_DATASET_ID" --evaluation-manifest-sha256 "$CUSTODIAN_MANIFEST_SHA256" > freeze.draft.json

# Separate human review and approval custody occur here.
# Final container mounts only final images plus the reviewed approved artifact.
run_eval python -m evaluation.staged_evaluation evaluate /evaluation-data/manifest.json /evaluation-data --freeze /review/freeze.approved.json --approved-freeze-sha256 "$INDEPENDENT_APPROVED_FREEZE_SHA256" > held-out-report.json
```

Adapt the wrapper's explicit read-only mounts for each command. Host stdout files
must stay private. Check nonzero exit status and stderr before consuming JSON.
Keep drafts and approved artifacts distinct and never overwrite prior evidence.
No real artifact was approved or generated from participant data in this task.

## Output separation and compatibility

Final evaluation never calls the calibration selector with FAR targets. It runs
pair scoring with an empty selection-target list and applies only frozen choices.
The shared scorer still computes diagnostic ROC/sweep arrays internally, but
final output removes those arrays, raw score lists, reference-threshold metrics
and reference uncertainty at both aggregate and condition levels. It never
returns evaluation-derived operating points or feeds evaluation scores into
selection. An approved independent evaluator can still infer information from
released final metrics; role/access and rerun policy remain necessary.

The legacy combined `accuracy_gallery` CLI now refuses any dataset not explicitly
labelled synthetic before inference. Existing synthetic diagnostic and smoke
workflows retain their behavior. Real authorized cohort users must use the staged
commands. Earlier documents' combined-manifest execution instructions are
historical and are superseded for authorized inference by this staged workflow.
Dataset readiness and independent intake remain unchanged.

## Verification

Host commands from repository root

```sh
python -m pytest -q -rs -p no:cacheprovider ai-service/evaluation/tests
python -m compileall -q ai-service/evaluation
git diff --check
```

Host result — 287 passed, zero failed, 25 skipped. Skips require isolated Docker,
Linux symlink semantics or a disposable evaluation database. Compilation and
`git diff --check` passed.

Built `dds-face-eval:isolation` using the current evaluation Dockerfile and ran
the full packaged suite against the documented pinned disposable pgvector image.
Docker result — 312 passed, zero failed, zero skipped. Tests retained the existing
no-external-network loopback namespace, read-only root, dropped capabilities,
non-root user, no-new-privileges and bounded tmpfs. Both full suites emitted the
existing Starlette HTTPX TestClient deprecation warning. The disposable database
container was stopped and removed after verification.

Tests cover a held-out filesystem access trap during calibration, early rejection
of mixed manifests, calibration-only output, default unapproved draft, missing
artifact/approval, pinned-byte tampering, invalid thresholds/evidence and mismatched
model/configuration/manifest/dataset identity. Cross-cohort subject/capture/image
reuse is rejected. A test-only synthetic approval fixture exercises a valid
frozen assessment; it is not an actual approver or permission record. Existing
metric regression tests still pass.

## Remaining limitations and human decisions

- The independent digest and approval evidence rely on trusted offline custody.
  This tool checks the record's structure and binding; it does not authenticate
  human identity, verify a digital signature, enforce reviewer roles, or manage
  revocation. Anyone who controls both the approved file and trusted pin can
  assert approval. Establish that trust procedure before real use.
- File permissions, mount provisioning, a durable access/run ledger and prevention
  of repeated peeking are external responsibilities. Lower-level Python helpers
  remain callable by a developer, and synthetic-vs-authorized metadata remains
  an operator assertion. This is an evaluation workflow gate, not a sandbox
  against a malicious local operator.
- No approved statistical targets, collection quotas or actual calibration/final
  data exist. Calibration may produce empirical choices from synthetic fixtures;
  those cannot establish reliable thresholds or complete Phase 1.
- Calibrated uncertainty and thresholded retrieval at the selected threshold are
  still unsupported. Final reports explicitly mark calibrated uncertainty
  unsupported. Unthresholded retrieval and fixed-threshold pair metrics are
  provided; reference CIs are not relabelled as calibrated CIs.
- An approved freeze cannot waive readiness, source/capture review, adult-only
  authorization, private retention/deletion or withdrawal. New code/model/runtime,
  manifest/configuration or threshold choices require a newly reviewed artifact
  and a decision on fresh held-out data after exposure.
- Approval policy, evidence authority, consent/provenance review, threshold/risk
  criteria, uncertainty scope and final release remain human decisions.

No production activation is authorized. `FACE_SEARCH_ENABLED=false` remains
mandatory. No commits, pushes, merges or deployments were performed.
