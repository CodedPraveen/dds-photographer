# Milestone 8 threshold calibration

**Status** · Framework implemented. Real calibration BLOCKED.

SFace uses validated 128-dimensional embeddings and cosine similarity. Existing
embedding normalization and similarity behavior are preserved. Accept scores
at or above the candidate threshold.

The evaluator sweeps observed score values on calibration only. For each
requested FAR target it selects the point with highest observed true acceptance
under that FAR, retaining the earlier, stricter point on a tie. A null threshold
represents rejecting every comparison. It applies that fixed threshold to the
held-out evaluation scores. Output includes both score distributions, sweeps,
ROC points, manifest fingerprint, configuration and pinned model identifiers.
Higher thresholds generally lower both false acceptance and true acceptance.

Synthetic smoke runs now emit no selected calibration thresholds. They report
`blocked_synthetic_smoke`. Unit tests use artificial scores solely to verify
arithmetic and output behavior. Strict outputs are labelled `empirical_only`
when operating points exist, or `blocked_missing_score_pairs` otherwise.
Empirical operating points require sample-size and uncertainty review before
reliability claims. Readiness checks pair existence, without establishing
statistical sufficiency. No operational threshold was selected in this task.

Use the strict command in the Milestone 7 report with a frozen, identity-disjoint
calibration cohort. Freeze the calibration choice before reviewing final
held-out results. Archive inputs and output privately for reproduction.
Authorized calibration samples, acceptance criteria, uncertainty analysis and
Docker verification remain pending. The production reference is unchanged.

Container regression verification passed using the existing phase3 image with
the current evaluation directory mounted read-only. PostgreSQL verification
remains pending. See the combined report for exact results and limitations.
