# SFace Phases 1–3 security remediation

**Scope** `SFace-inte` and PR #17. Evaluation only. The reviewed findings and the additional defects below were classified within the isolated evaluation environment. The audit did not confirm a P1 finding.

## Findings and changes

| Item | Classification | Root cause and resolution | Regression coverage |
| --- | --- | --- | --- |
| P2.1 Model-verification exit status | FIXED | The previous success predicate allowed blocked entries and an empty manifest. The CLI emits one JSON object and returns `0` only when YuNet, SFace, and all other listed artifacts verify. A missing required model has an explicit failed entry. Blocked, failed, empty, and incomplete manifests return `2`. | All seven required model-status combinations, the overall status, and a single JSON response. |
| P2.2 Browser headers | FIXED | The guard already rejected `Origin` and `Sec-Fetch-Site`. It now also rejects `Sec-Fetch-Mode`, `Sec-Fetch-Dest`, and `Sec-Fetch-User` before inference. This was incomplete browser-header enforcement in a loopback-only service. The audit did not find external reachability or a CORS bypass. | Each header gets `403` independently. A literal loopback request without these headers still works. |
| P2 File-based image validation | FIXED | The CLI's older dataset and adapter readers decoded via unrestricted `imread`. They now read at most the encoded size limit plus one byte and reuse the strict PNG decoder. The sample dataset paths use `.png`. | File-based validation and YuNet accept a controlled PNG. Dataset validation, YuNet, and SFace pair evaluation reject JPEG before inference. Existing PNG corruption, CRC, chunk order, trailing-data, and dimension tests passed. |
| P2 Dataset validation | FIXED | The path guard checked only a final-component symlink. It now rejects linked intermediate components and retains resolved containment, authorization, size, and checksum checks. Invalid UTF-8 and malformed authorization metadata surface as dataset validation failures. | Final and intermediate links, hash mismatch, malformed metadata, UTF-8, and the existing path/auth tests. |
| P2 Temporary cleanup scope | FIXED | The stale sweep considered any old directory in its configured root. Cleanup now requires an evaluation run name and ownership marker and skips symbolic links and junctions. A cleanup failure returns a safe, generic error. | Fresh and unrelated directories survive, only a marked stale directory is removed, and denied cleanup returns a generic failure. Existing CLI cleanup result tests passed. |
| Artifact integrity and approval bypass | NOT REPRODUCED | SHA-256 and the real OpenCV parser remain mandatory before either backend is created. The verifier rejects LFS pointers, missing artifacts, and paths that resolve outside the model directory. Manifest and file-read errors were normalized to artifact failures. Evaluation approval remains separate from production authorization. | Existing invalid-ONNX, injected-backend, checksum, provenance and production-approval tests, plus missing, traversal, and symlink checks. The two official artifacts passed the real verifier. |
| Embedding leakage and batch isolation | NOT REPRODUCED | The one-face rule and numeric validation remain in place. The API emits only the approved metadata fields. A batch is limited to 16 inputs, body and decoded-image sizes are bounded, and one request holds the processing slot at a time. | Real zero-, one-, and two-face fixtures, malformed landmarks and embeddings, mixed batches, no persistence or biometric logging, and concurrent request admission with liveness available. |
| FastAPI isolation and lifecycle | NOT REPRODUCED | The launcher requires the prescribed container and uses one worker on `127.0.0.1`. Engine startup and inference check isolation. The guard checks the immediate peer and literal host, and Uvicorn ignores proxy headers. The Docker workflow publishes no ports, disables networking, and runs without capabilities or write access to the root filesystem. | Launcher flags and refusal, live socket integration, health/readiness, shutdown, spoofed peer headers, lost isolation, request sizes and body timeout, and safe errors. |
| Supply-chain hardening | FIXED | The evaluation image previously resolved a floating base and unpinned transitives, and broadly copied the evaluation directory. The image now uses the verified official base digest, hashed binary wheels, root-owned app files, a non-root evaluator, and a build-context and image allowlist. The existing Actions references were replaced by the full commits resolved from their current tags. The evaluation workflow uses read-only checkout permissions and disables credential persistence. | Clean hash-enforced image build, `pip check`, guarded runtime smoke tests, and the full suite in the rebuilt image. |

## Files changed

- CLI and model verification in `evaluation/cli.py` and `evaluation/artifacts.py`.
- HTTP guard in `evaluation/api.py`.
- File-format, dataset, adapter, and cleanup fixes in `evaluation/images.py`, `evaluation/dataset.py`, `evaluation/evaluation.example.json`, `evaluation/yunet.py`, `evaluation/sface.py`, and `evaluation/cleanup.py`.
- Regression tests in `evaluation/tests/test_api.py` and `evaluation/tests/test_remediation.py`.
- Supply chain and packaging in `evaluation/Dockerfile`, `evaluation/Dockerfile.dockerignore`, `evaluation/requirements.lock`, and the repository's three GitHub workflow files.
- Compliance and attribution in `evaluation/SFACE_COMPLIANCE.md`, `evaluation/licenses/`, `ai-service/.gitignore`, and this report.

## Verification executed

```powershell
docker build -f ai-service/evaluation/Dockerfile -t dds-face-eval:phase3 ai-service
docker run --rm --network none --read-only `
  --cap-drop=ALL --security-opt no-new-privileges `
  --cpus=2 --memory=2g --tmpfs /tmp:rw,noexec,nosuid,size=128m `
  dds-face-eval:phase3 sh -ec 'python -m pip check && python -m evaluation.cli check-env --model-dir evaluation/models --temp-root /tmp/evaluation && python -m evaluation.cli verify-models --models evaluation/models.json --model-dir evaluation/models && python -m pytest evaluation/tests -q -p no:cacheprovider'
git diff --check
```

- **Docker suite** 183 passed, zero skipped. The only pytest warning was Starlette's existing HTTPX TestClient deprecation. This run includes the CLI matrix, PNG parser, inference and batch tests, live FastAPI tests, authorization and isolation checks, and cleanup.
- **Runtime and models** Python 3.12.16, OpenCV 4.10.0, and a clean `pip check`. Isolation passed. YuNet and SFace both returned `verified` with `APPROVED_FOR_EVALUATION` and `production_authorized: false`. The expected SHA-256 values and model bytes were preserved.
- **Host suite** 179 passed and four skipped. The skipped tests require the isolated container or Linux symbolic links and all ran in Docker.
- **Workflow syntax** Parsed all three workflow files locally. The lock-install command uses a folded YAML scalar because the pip option contains a colon.
- **Hosted checks** The remediation commit's status is tracked in [PR #17 checks](https://github.com/CodedPraveen/dds-photographer/pull/17/checks).

## Remaining items

| Item | Classification | Current boundary |
| --- | --- | --- |
| Exact SFace checkpoint and training data | STILL OPEN | Obtain documentation tied to the published model hash. [OpenCV Zoo issue #313](https://github.com/opencv/opencv_zoo/issues/313) |
| Commercial use and redistribution rights | STILL OPEN | Confirm the scope of the grant and upstream rights for these exact weights and assess license, attribution, and applicable NOTICE obligations. The upstream license texts are tracked and packaged. [Compliance record](evaluation/SFACE_COMPLIANCE.md) |
| Production authorization | STILL OPEN | Both models remain evaluation-only. Production requires explicit approval after licensing, provenance, privacy, and security review. |
| Real-photo accuracy and similarity thresholds | STILL OPEN | Only controlled synthetic fixtures were used. Authorized real-photo evidence, accuracy, false-match rates, and threshold selection remain outstanding. |
| Runtime and lock scope | ACCEPTED LIMITATION | The hash lock was verified on Linux amd64 and Python 3.12. The 10-second deadline covers request-body reads. OpenCV inference is serialized and bounded by input and container resources. Active native inference has no per-request cancellation deadline. |
| Local evaluation authorization and historical temp folders | ACCEPTED LIMITATION | Per-item assertions rely on the trusted in-container caller. Old unmarked directories are deliberately outside the automated cleanup scope. |

PR #17 remains outside the merge scope. Phase 4 was not started.
