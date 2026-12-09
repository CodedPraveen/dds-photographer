import assert from "node:assert/strict";
import test from "node:test";

import sharp from "sharp";

import { renderGalleryPoster } from "./gallery-poster.mjs";

test("poster is a vertical PNG with a cover photo and URL-specific QR", async () => {
  const coverBytes = await sharp({
    create: { width: 800, height: 600, channels: 3, background: "#ee8844" },
  })
    .png()
    .toBuffer();
  const options = {
    title: "Wedding Celebration",
    brandName: "Photographer Studio",
    contactText: "Contact studio",
    coverBytes,
  };
  const first = await renderGalleryPoster({
    ...options,
    galleryUrl: "https://example.test/gallery/signed-token-a",
  });
  const second = await renderGalleryPoster({
    ...options,
    galleryUrl: "https://example.test/gallery/signed-token-b",
  });
  const metadata = await sharp(first).metadata();
  assert.equal(metadata.format, "png");
  assert.equal(metadata.width, 1080);
  assert.equal(metadata.height, 1600);
  assert.notDeepEqual(first, second, "QR changes with gallery URL");
  const coverPixel = await sharp(first)
    .extract({ left: 100, top: 500, width: 1, height: 1 })
    .raw()
    .toBuffer();
  assert.ok(coverPixel[0] > coverPixel[2], "cover image is present");
  const changedTitle = await renderGalleryPoster({
    ...options,
    title: "Other Event",
    galleryUrl: "https://example.test/gallery/signed-token-a",
  });
  assert.notDeepEqual(first, changedTitle, "title is rendered into image");
});
