import assert from "node:assert/strict";
import test from "node:test";

import { createGalleryWithWatermarkSnapshot } from "./gallery-watermark-snapshot.mjs";

test("new galleries snapshot current watermark without changing older galleries", async () => {
  const galleries = [];
  let currentWatermarkId = "watermark-a";
  const tx = {
    studioSettings: { findUnique: async () => ({ currentWatermarkId }) },
    gallery: {
      create: async ({ data }) => {
        const gallery = { ...data };
        galleries.push(gallery);
        return gallery;
      },
    },
  };
  await createGalleryWithWatermarkSnapshot(tx, { title: "Gallery A" });
  currentWatermarkId = "watermark-b";
  await createGalleryWithWatermarkSnapshot(tx, { title: "Gallery B" });
  assert.equal(galleries[0].watermarkAssetId, "watermark-a");
  assert.equal(galleries[1].watermarkAssetId, "watermark-b");
  currentWatermarkId = null;
  await createGalleryWithWatermarkSnapshot(tx, { title: "Gallery C" });
  assert.equal(galleries[2].watermarkAssetId, null);
});
