# Gallery accuracy evaluation

Run the fixture generator from `ai-service` with `python -m evaluation.generate_accuracy_fixture <directory>`. Mount that directory read-only in the network-isolated evaluator, following [the pgvector environment setup](PGVECTOR_EVALUATION.md). Run `python -m evaluation.accuracy_gallery /fixtures/manifest.json /fixtures --far 0 0.01 --smoke` for the bundled one-identity fixture. Omit `--smoke` for a multi-identity evaluation dataset.

Use [dataset readiness](DATASET_READINESS.md) to prepare and validate new cohorts. The strict accuracy runner repeats that preflight before initializing the models.

## Dataset and metrics

The runner uses the existing authorization, file size, checksum, path and runtime isolation checks. Each eligible case carries `expected_face_count` and a `labels` object with the following fields.

```json
{
  "split": "evaluation",
  "role": "media",
  "gallery_id": "synthetic-scope",
  "media_id": "synthetic-photo",
  "capture_id": "capture-103",
  "annotations_verified": true,
  "conditions": ["frontal", "multi_face"],
  "faces": [
    {"subject": "subject-b", "bbox": [310, 92, 114, 150]},
    {"subject": "subject-a", "bbox": [100, 80, 120, 160]}
  ]
}
```

Each box is `[x, y, width, height]` in submitted-image pixels. Subject labels are evaluation pseudonyms. A probe requires one annotated face. Media IDs must be unique within their split and gallery. Box order has no effect on the assignment. Store annotations for the checksummed image and keep each reviewed subject-to-box association with that annotation.

## Verifying associations

The runner checks annotation counts and rejects malformed or duplicate boxes before scoring. Each image is rechecked against the current YuNet detections. An annotation must have exactly one detection at or above the intersection-over-union threshold, and detections cannot be shared between annotations. The default threshold is 0.55. Set `--annotation-min-iou` to a number in `(0, 1]` to run an explicit tolerance experiment. Record the setting with results. Tests cover the inclusive IoU boundary, a stricter threshold, reordered detections, shifted boxes, duplicate detector indices, and ambiguous assignments in both directions.

A count mismatch, missing match, or ambiguous match rejects that case's associations from scoring and increments a separate scan counter. Its annotated relevant media remain eligible to count as retrieval misses. Detection statuses and individual embedding failures are reported independently. A correctly associated face with a failed embedding contributes no pair score.

## Split and pair validation

A trial compares a verified and successfully embedded probe with each verified and successfully embedded face in another image in the same gallery and split. Equal subject labels define genuine pairs, and different labels define impostor pairs. A failed probe produces an empty retrieval result. Verification rates are conditional on successfully embedded pairs. Gallery retrieval uses the maximum face score per media and tracks rank-1 hit rate, macro Recall@K, and correctly retrieved, incorrectly retrieved and missed media at the experimental reference threshold.

The runner rejects subject labels, image checksums and capture IDs shared across calibration and evaluation. It also rejects a checksum shared between probe and media roles. Strict evaluation requires at least two identities and annotated genuine and impostor pair coverage in each supplied split. It rejects shared probe and gallery captures. The capture ID records declared provenance. Assign derivatives of the same source the same capture ID. The loader cannot establish that differently declared captures are independent. Synthetic smoke mode permits a shared capture and missing pair classes and marks its output as smoke evidence.

The runner can select a threshold for a requested FAR from calibration and evaluate that fixed point on held-out identities. The evaluation ROC and its operating points are descriptive summaries of that split. Tests verify the tie-handling and calibration transfer against known thresholds and scores.

## Observed smoke result

The bundled fixture contains one synthetic identity, one probe and three derived gallery images from one capture. The gallery has one dimmed image, one resized image, and a composite containing two copies of the same identity. The pinned YuNet and SFace models verified all four images' explicit annotations. Genuine cosine scores were 0.9761–0.9980. At 0.363, all four genuine pairs passed and the probe returned all three relevant media. Rank-1 was 1/1 and Recall@1, @5 and @10 was 1/3, 3/3 and 3/3 respectively. The calibration split was empty. See [machine-readable smoke results](gallery_accuracy_results.json).

The separate two-identity unit fixture renders distinguishable synthetic icons with controlled model responses. It validates association and metric calculations for genuine and impostor pairs, a multi-face image, scoring errors, and missed media. It supplies no recognition-quality evidence.

Four correlated genuine pairs and a single query cannot establish recognition accuracy. FAR, ROC/AUC, TAR at a specified FAR and calibrated thresholds are unavailable because there were no impostor trials or calibration subjects in the pinned-model run. The smoke result provides pipeline evidence for the specific frontal, dimmed, resized and composite fixtures. No authorized independent multi-identity image set was available for measuring model accuracy.

| Threshold | Fixture false rejections | FAR |
| ---: | ---: | --- |
| 0.363 | 0/4 | Unavailable |
| 0.90 | 0/4 | Unavailable |
| 0.98 | 2/4 | Unavailable |
| 1.00 | 4/4 | Unavailable |
