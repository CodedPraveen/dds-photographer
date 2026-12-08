# Milestone 7 baseline evaluation

**Status** · Framework implemented. Authorized baseline BLOCKED.

Strict CLI runs call `audit_dataset` before constructing the engine. The
validator separates identities across calibration and evaluation, while the
same identity needs independent probe and gallery captures within a split.
It rejects duplicate checksums, role capture reuse, and unreviewed boxes.

The runner records the manifest fingerprint, full readiness summary, pinned
model identifiers, IoU, FAR targets and retrieval K. The readiness summary
includes image hashes and model versions. Model artifact hashes and detector
configuration are pinned in `models.json`, with integrity checks at startup.
Archive that manifest and the runtime dependency versions with each private run.

Existing outputs include scan and per-face failure counts, annotation mismatch
counts, genuine/impostor similarity distributions, reference FAR/FRR,
ROC/AUC, gallery retrieval recall, and correct/incorrect/missed media counts.
Comparison rates cover successful embeddings. Detection failures also affect
retrieval and must be reviewed separately. Precision/F1 and confidence intervals
remain future reporting work. No accuracy metrics were generated in this task.

The checked-in readiness report is rejected for shared probe/media capture,
with one identity, no impostor comparisons and no calibration cohort. Its
synthetic smoke results cannot establish baseline accuracy.

After the private cohort passes the collection guide, run inside the prescribed
isolated container (using the Docker arguments in DATASET_READINESS.md).

```powershell
docker run @evalDockerArgs python -m evaluation.accuracy_gallery /fixtures/manifest.json /fixtures --far 0 0.001 0.01
```

Save stdout privately, check the process exit status, and retain stderr on failure.
Docker execution and authorized data validation remain pending.

Container regression verification passed using the existing phase3 image with
the current evaluation directory mounted read-only. PostgreSQL verification
remains pending. See the combined report for exact results and limitations.
