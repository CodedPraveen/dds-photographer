# Gallery accuracy evaluation

Run the fixture generator from `ai-service` with `python -m evaluation.generate_accuracy_fixture <directory>`. Mount that directory read-only in the network-isolated evaluator, following [the pgvector environment setup](PGVECTOR_EVALUATION.md). Run `python -m evaluation.accuracy_gallery /fixtures/manifest.json /fixtures --far 0 0.01` in the evaluator.

## Dataset and metrics

The runner uses the existing authorization, file size, checksum and path checks. Labelled cases carry a split, gallery ID, probe or media role, a media ID for gallery photos, an ordered subject list and optional condition labels. The model ID and version come from the pinned engine. The subject list follows increasing detection-box x coordinate, then y coordinate. Label fixtures only when their face positions have an unambiguous order. The runner excludes a media image from pair scoring when the detected count disagrees with the annotation and still counts its known relevant media as potential retrieval misses.

A trial compares a successfully embedded probe with each successfully embedded labelled face in another, byte-distinct image in the same gallery and split. Equal subject labels define genuine pairs, and different labels define impostor pairs. A failed probe produces an empty retrieval result. Verification rates are conditional on successfully embedded pairs. Gallery retrieval uses a maximum face score per media and tracks rank-1 hit rate, macro Recall@K, and correctly retrieved, incorrectly retrieved and missed media at the experimental reference threshold.

The runner rejects a subject label or image checksum shared across calibration and evaluation. It can select a threshold for a requested FAR from calibration and evaluate that fixed point on the held-out set. The evaluation ROC and its operating points are descriptive summaries of that split and do not select thresholds for held-out evaluation.

## Observed smoke result

The bundled fixture contains one synthetic identity, one probe and three derived gallery images. The gallery has one dimmed image, one resized image, and a composite containing two copies of the same identity. All four inputs were processed by the pinned YuNet and SFace models. Genuine cosine scores were 0.9761–0.9980. At 0.363, all four genuine pairs passed and the probe returned all three relevant media. Rank-1 was 1/1 and Recall@1, @5 and @10 was 1/3, 3/3 and 3/3 respectively. The calibration split was empty. See [machine-readable results](gallery_accuracy_results.json).

Four correlated genuine pairs and a single query cannot establish recognition accuracy. FAR, ROC/AUC, TAR at a specified FAR and calibrated thresholds are unavailable because there were no impostor trials or calibration subjects. The smoke result provides pipeline evidence for the specific frontal, dimmed, resized and composite fixtures. Non-frontal, occluded, independent-capture, demographic and real-gallery performance remain unmeasured.

| Threshold | Fixture false rejections | FAR |
| ---: | ---: | --- |
| 0.363 | 0/4 | Unavailable |
| 0.90 | 0/4 | Unavailable |
| 0.98 | 2/4 | Unavailable |
| 1.00 | 4/4 | Unavailable |
