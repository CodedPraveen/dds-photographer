import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { importSyntheticEvaluation } from "../src/features/private-gallery/server/evaluation-handoff.mjs";
import { rejectProductionSearch, searchAvailability } from "../src/features/private-gallery/server/search-boundary.mjs";
import { selectCurrentGalleryMatches } from "../src/features/private-gallery/server/search-results.mjs";

test("matches require current gallery, revision, availability and model identity", () => {
  const media = [
    { id: "ok", galleryId: "g", storageStatus: "READY", trash: null, lifecycle: { galleryId: "g", revision: 2, deleted: false }, altText: "Photo" },
    { id: "other", galleryId: "h", storageStatus: "READY", trash: null, lifecycle: { galleryId: "h", revision: 2, deleted: false } },
    { id: "deleted", galleryId: "g", storageStatus: "DELETING", trash: {}, lifecycle: { galleryId: "g", revision: 3, deleted: true } },
  ];
  const match = (mediaId, mediaRevision = 2, galleryId = "g") => ({ mediaId, mediaRevision, galleryId, modelId: "sface", modelVersion: "eval" });
  assert.deepEqual(selectCurrentGalleryMatches({ galleryId: "g", media, matches: [match("ok"), match("ok"), match("other"), match("deleted", 3), match("ok", 1), match("ok", 2, "h")] }), [{ id: "ok", altText: "Photo" }]);
});

test("production search remains unavailable", () => {
  assert.equal(searchAvailability().enabled, false);
  assert.equal(rejectProductionSearch().status, 403);
});

test("imports actual evaluation result shape and applies current media filtering", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "dds-eval-"));
  const resultPath = path.join(root, "result.json");
  await writeFile(resultPath, JSON.stringify({
    version: 1,
    dataset_type: "synthetic",
    gallery_id: "synthetic-smoke",
    model: { id: "sface", version: "2021dec" },
    matches: [
      { galleryId: "synthetic-smoke", mediaId: "synthetic-dim", mediaRevision: 1, modelId: "sface", modelVersion: "2021dec" },
      { galleryId: "synthetic-smoke", mediaId: "synthetic-small", mediaRevision: 0, modelId: "sface", modelVersion: "2021dec" },
    ],
  }));
  const result = await importSyntheticEvaluation({
    resultPath,
    galleryId: "synthetic-smoke",
    manifest: { gallery_id: "synthetic-smoke", fixtures: [{ media_id: "synthetic-dim", revision: 1 }, { media_id: "synthetic-small", revision: 1 }] },
    media: [
      { id: "synthetic-dim", galleryId: "synthetic-smoke", storageStatus: "READY", trash: null, lifecycle: { galleryId: "synthetic-smoke", revision: 1, deleted: false }, altText: "Dim" },
      { id: "synthetic-small", galleryId: "synthetic-smoke", storageStatus: "READY", trash: null, lifecycle: { galleryId: "synthetic-smoke", revision: 1, deleted: false }, altText: "Small" },
    ],
  });
  assert.equal(result.evaluationOnly, true);
  assert.deepEqual(result.matches, [{ id: "synthetic-dim", altText: "Dim" }]);
});
