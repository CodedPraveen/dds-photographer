import assert from "node:assert/strict";
import { test } from "node:test";

import { canServeStorefrontImage, detectImageType, validateUpload, validSlot } from "./image-utils.mjs";

test("detects image type from bytes, not the filename", () => {
  assert.equal(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0x00])), "jpeg");
  assert.equal(detectImageType(Buffer.from("not an image")), null);
  assert.throws(() => validateUpload(Buffer.from("not an image"), { format: "jpeg", width: 10, height: 10 }));
});

test("rejects oversized and mismatched images", () => {
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
  assert.throws(() => validateUpload(jpg, { format: "png", width: 10, height: 10 }));
  assert.throws(() => validateUpload(jpg, { format: "jpeg", width: 8001, height: 10 }));
  assert.throws(() => validateUpload(Buffer.alloc(15 * 1024 * 1024 + 1), { format: "jpeg", width: 10, height: 10 }));
});

test("limits slots and public delivery to versioned storefront rows", () => {
  assert.equal(validSlot("HERO", "hero-4"), true);
  assert.equal(validSlot("HERO", "hero-5"), false);
  const id = "12345678-1234-1234-1234-123456789abc";
  const row = { id, isActive: true, mimeType: "image/webp", storageKey: `storefront/${id}/photo.webp`, updatedAt: new Date(0) };
  assert.equal(canServeStorefrontImage(row, id, "0"), true);
  assert.equal(canServeStorefrontImage(null, id, "0"), false);
  assert.equal(canServeStorefrontImage({ ...row, storageKey: `galleries/${id}/private.webp` }, id, "0"), false);
  assert.equal(canServeStorefrontImage(row, id, "1"), false);
});
