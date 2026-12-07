# Milestones 7–9 progress

Framework improvements implemented. Real baseline, reliable calibration and
condition-specific robustness validation remain BLOCKED by missing authorized
data. Milestone 10 remains future work.

Changed accuracy_gallery.py to record manifest SHA-256, readiness provenance,
FAR/K configuration and calibration status. Synthetic smoke runs no longer
apply selected calibration thresholds. Two focused tests exercise the new
report output. Existing readiness and matching calculations are preserved.
DATASET_READINESS.md contains the preceding Milestone 6 working-tree changes
and was preserved. The three milestone reports document current capabilities
and pending work.

## Verification

Host Python 3.13.3 command from repository root

```sh
python -m pytest -q -rs -p no:cacheprovider ai-service/evaluation/tests
python -m compileall -q ai-service/evaluation
git diff --check
```

Host suite passed 224 tests, skipped 25, with one existing Starlette HTTPX
TestClient deprecation warning. Skips require isolated Docker, disposable
PostgreSQL or Linux symlink semantics. Compilation and diff checks passed.

Docker initially returned permission denied for its Linux engine pipe inside
the sandbox. Access outside the sandbox succeeded. The existing phase3 image
ran current code through a read-only evaluation directory mount.

```powershell
docker run --rm --network none --read-only --cap-drop=ALL --security-opt no-new-privileges --cpus=2 --memory=2g --tmpfs /tmp:rw,noexec,nosuid,size=128m --mount "type=bind,source=C:\Project Overall\studio\dds\ai-service\evaluation,target=/evaluation/evaluation,readonly" dds-face-eval:phase3 python -m pytest -q -rs -p no:cacheprovider evaluation/tests
```

Container suite passed 224 tests, skipped two modules because psycopg is absent
from that existing image, with the same deprecation warning. This verifies
container model/isolation tests but leaves PostgreSQL coverage pending. A fresh
build from the current Dockerfile and disposable ai_private database suite
remain unverified. No Node files changed, so Node lint/build were inapplicable.

## Pending tasks

- Supply authorized, independent multi-identity PNGs and reviewed annotations.
- Supply a separate calibration cohort and approve statistical sample-size and
  uncertainty criteria. Strict readiness alone establishes no reliability.
- Include authorized low-resolution, blur, lighting, pose and occlusion cases.
- Run strict readiness and freeze private inputs and fingerprints.
- Run the strict baseline/calibration command in the Milestone 7 report.
- Build the current evaluator image and run disposable PostgreSQL tests using
  PGVECTOR_EVALUATION.md. Exercise the failure scenarios in Milestone 9.
- Complete precision/F1 and confidence-interval reporting and production-boundary
  exposure review before claiming comprehensive milestone closure.

Production code, APIs, Prisma and migrations were untouched. The feature flag
was untouched and face search remains disabled. No dataset was collected or
uploaded, no real accuracy results or operational threshold were generated,
and no commit, merge or deployment was performed.

## Independent intake update

Added `dataset_intake.py` for two separately prepared cohort manifests. It
reuses strict dataset readiness and cross-split validation. Existing default
single-manifest behavior still requires an evaluation split; explicit cohort
mode allows calibration-only auditing and requires cohort-pure eligible rows.
No strict acceptance rule was removed. Added 15 synthetic intake tests covering
cross-cohort identity/capture/hash overlap, authorization, boxes, duplicates,
missing roles or pair classes, checksum mismatches and absent inputs.

Current separate and combined intake reports are NOT READY. Both contain zero
images, faces, identities, captures, probes, media and comparison pairs because
no authorized inputs were supplied. Identity separation is not verified.
Statistical sufficiency is not established. Adult status and permission require
private curator review. No real-data evaluation or calibration was performed.

Host tests passed 239, skipped 25, failed zero. Docker full suite passed 264,
skipped zero, failed zero using `dds-face-eval:intake` and the documented
isolated disposable PostgreSQL setup. Existing Starlette TestClient deprecation
warning remains. Host skips require Docker, Linux symlinks or the disposable
database. Focused PostgreSQL modules passed 25 with zero skips or failures.
Python compilation and `git diff --check` passed. Production boundaries and
matching algorithms/thresholds remain unchanged. Private authorized adult
cohorts and reviewed manifests are the remaining intake prerequisites.
