# Accuracy dataset readiness

Use an explicitly authorized folder of evaluation PNGs. Keep the folder and its manifest private. The manifest contains file paths and pseudonymous labels. The readiness report contains aggregate counts and checksums.

## Prepare and review

Mount the image directory read-only at `/fixtures` in the existing isolated evaluator. From the host, redirect the preparation command's stdout to a draft manifest. The authorization flag records the operator's confirmation that the submitted images are authorized for evaluation. Use `synthetic` as the dataset type only for synthetic inputs.

```sh
run_eval python -m evaluation.dataset_readiness prepare /fixtures \
  --dataset-id cohort-01 --dataset-type authorized_non_production --authorized > manifest.draft.json
```

The draft uses the existing accuracy manifest structure. It records a stable case ID, relative path, SHA-256 and `image_size` as `[width, height]`. It leaves the split, role, gallery and media IDs, subject labels, capture provenance, and boxes blank. Draft rows start excluded.

For each reviewed image, verify every subject-to-box association against the image and its authorized provenance. Enter `expected_face_count` and one `labels.faces` entry per face with a pseudonymous `subject` and pixel `bbox` in `[x, y, width, height]` order. Set `labels.annotations_verified` to `true` after review. Assign a pseudonymous `capture_id` from the source record. Crops, exports and transformations of the same source use the same capture ID. Assign the split, probe or media role, gallery ID and, for media, a gallery-scoped media ID. Enter capture characteristics in `conditions` and keep identity details out of those tags. Mark accepted rows eligible and remove their exclusion field. Retain exclusions with a reason supported by the existing manifest.

## Check and fingerprint

Mount the reviewed manifest read-only with the images and run the preflight. Repeat `--expected-condition` to list conditions to check for coverage.

```sh
run_eval python -m evaluation.dataset_readiness check /fixtures/manifest.json /fixtures \
  --expected-condition frontal --expected-condition non-frontal --expected-condition occlusion \
  > readiness.json
```

The command exits with status 1 when strict validation fails and still writes the report. It checks file safety and hashes, reviewed annotations, actual PNG dimensions, overlapping or out-of-frame boxes, duplicate eligible images and media IDs, declared capture separation, and genuine and impostor coverage by split. The report records the manifest and eligible image hashes, pinned model IDs and versions, annotation IoU, split, and readiness tool version. Per-condition counts and missing expected conditions describe coverage. They do not change the strict manifest acceptance rules.

Preflight does not load a recognition model. It uses the configured IoU to flag overlapping annotations before inference. Detecting ambiguity against live detector outputs remains part of the existing accuracy runner. Distinct declared capture IDs do not prove independent capture. The curator must verify the original source, authorization and split assignments. Strict accuracy runs repeat the preflight before model initialization.

## Recorded readiness

The [readiness report](gallery_dataset_readiness.json) covers the already authorized synthetic smoke inputs. It records four images, one probe, three media items, five annotated faces, one identity and one declared capture. There are four potential genuine pairs, no impostor pairs and no calibration cohort. Strict readiness rejected probe and media reuse of the same source. Non-frontal and occlusion coverage are absent. No authorized independent multi-identity cohort was provided, so no recognition accuracy run was performed for this milestone.
