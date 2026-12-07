# Milestone 9 robustness and security

**Status** · Existing framework reviewed. Host regression tests run. Real-image
robustness and container/database verification remain pending.

Existing engine tests cover malformed/unsupported/corrupt inputs, invalid
embeddings, unauthorized input rejection, batch per-image failures and zero,
one and multiple faces. Annotation tests cover missing faces, stale boxes,
ambiguous associations and duplicate detector indices. Gallery and persistence
tests exercise gallery scoping, versions, replacement and failure behavior.
These synthetic and mocked checks establish control behavior only.

Run the complete evaluation suite using the command in the combined report.
Tests with isolation or PostgreSQL prerequisites can skip on the host. Inspect
skip reasons and rerun them in the isolated environment before closure.

Authorized low-resolution, blurry, poorly lit, angled and occluded images are
still required. Record each condition in the private manifest and review scan
counts, annotation failures and missing embeddings alongside comparisons.
Zero-face media can have an empty annotation list and count zero. A probe
requires exactly one annotation. Invalid file tests belong in the test suite
because strict readiness rejects invalid eligible inputs before inference.

Pending verification includes live database outage and connection failures,
malformed/missing stored embeddings, partial replacement rollback, repeated
indexing, deletion and cleanup, cross-gallery reuse and model mismatch. Existing
tests should be rerun against disposable ai_private persistence. No production
credentials may enter this environment. Isolation checks reject credential
variables and enforce read-only mounts, non-root execution, dropped capabilities
and absent external routes. Production endpoint and log exposure audits remain
pending. Private scores, hashes and reports need access control even when they
contain no names.

Container regression verification passed using the existing phase3 image with
the current evaluation directory mounted read-only. PostgreSQL verification
remains pending. See the combined report for exact results and limitations.
