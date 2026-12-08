import assert from "node:assert/strict";
import test from "node:test";

import { selectCurrentGalleryMatches } from "../src/features/private-gallery/server/search-results.mjs";
import { rejectProductionSearch, searchAvailability } from "../src/features/private-gallery/server/search-boundary.mjs";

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
