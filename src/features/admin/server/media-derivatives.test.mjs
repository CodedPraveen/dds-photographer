import assert from "node:assert/strict";
import test from "node:test";

import { getMediaVariantRecord, readMediaVariant } from "./media-derivatives.mjs";

const media = {
  id: "media-1",
  galleryId: "gallery-1",
  storageKey: "original.jpg",
  storageProvider: "LOCAL_POSTGRES",
  mimeType: "image/jpeg",
  sizeBytes: 100,
  versions: [{
    isActive: true,
    originalObjectKey: "original.jpg",
    derivatives: [
      { derivativeType: "THUMBNAIL", processingStatus: "READY", objectKey: "thumb.webp", format: "webp", sizeBytes: 20 },
      { derivativeType: "GALLERY", processingStatus: "READY", objectKey: "medium.webp", format: "webp", sizeBytes: 50 },
    ],
  }],
};

test("ready thumbnail and medium derivatives retain the original", async () => {
  const prisma = { galleryMedia: { findFirst() { throw new Error("unexpected query"); } } };
  assert.equal((await readMediaVariant({ prisma, media, variant: "thumbnail" })).storageKey, "thumb.webp");
  assert.equal((await readMediaVariant({ prisma, media, variant: "medium" })).storageKey, "medium.webp");
  assert.equal(getMediaVariantRecord(media, "original").storageKey, "original.jpg");
});

test("missing media ID never queries Prisma", async () => {
  const prisma = { galleryMedia: { findFirst() { throw new Error("queried"); } } };
  await assert.rejects(readMediaVariant({ prisma, media: { ...media, id: undefined }, variant: "thumbnail" }), TypeError);
});

test("refresh lookup is gallery scoped and denies missing records", async () => {
  let lookup;
  const prisma = {
    galleryMedia: { async findFirst(args) { lookup = args.where; return null; } },
    gallery: { async findUnique() { throw new Error("unexpected gallery lookup"); } },
  };
  const result = await readMediaVariant({ prisma, media: { ...media, versions: [] }, variant: "thumbnail" });
  assert.equal(result, null);
  assert.deepEqual(lookup, { id: "media-1", galleryId: "gallery-1" });
});

test("unwatermarked media can fall back to the original", async () => {
  const prisma = {
    galleryMedia: { async findFirst() { return { ...media, versions: [] }; } },
    gallery: { async findUnique() { return { watermarkAssetId: null }; } },
  };
  const result = await readMediaVariant({ prisma, media: { ...media, versions: [] }, variant: "medium" });
  assert.equal(result.storageKey, "original.jpg");
  assert.equal(result.fallback, true);
});

test("watermarked media never falls back to the unwatermarked original", async () => {
  const prisma = {
    galleryMedia: { async findFirst() { return { ...media, versions: [] }; } },
    gallery: { async findUnique() { return { watermarkAssetId: "watermark-1" }; } },
  };
  const result = await readMediaVariant({ prisma, media: { ...media, versions: [] }, variant: "thumbnail" });
  assert.equal(result, null);
});
