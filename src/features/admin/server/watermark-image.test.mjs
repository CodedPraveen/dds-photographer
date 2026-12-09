import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import sharp from "sharp";

import { applyWatermark } from "./watermark-image.mjs";

const watermark = await sharp({
  create: {
    width: 100,
    height: 40,
    channels: 4,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  },
})
  .composite([
    {
      input: await sharp({
        create: {
          width: 50,
          height: 40,
          channels: 4,
          background: { r: 0, g: 0, b: 255, alpha: 1 },
        },
      })
        .png()
        .toBuffer(),
      left: 50,
      top: 0,
    },
  ])
  .png()
  .toBuffer();

for (const [width, height] of [
  [800, 500],
  [500, 800],
]) {
  test(`watermark stays at the top right on ${width}x${height}`, async () => {
    const original = await sharp({
      create: {
        width,
        height,
        channels: 3,
        background: { r: 240, g: 0, b: 0 },
      },
    })
      .png()
      .toBuffer();
    const checksum = createHash("sha256").update(original).digest("hex");
    const marked = await applyWatermark(original, watermark);
    assert.equal(createHash("sha256").update(original).digest("hex"), checksum);
    const { data, info } = await sharp(marked)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const pixel = (x, y) =>
      data.subarray(
        (y * width + x) * info.channels,
        (y * width + x) * info.channels + 3,
      );
    assert.ok(
      pixel(width - 35, 35)[2] > 100,
      "opaque blue watermark appears at top right",
    );
    assert.ok(pixel(35, 35)[0] > 150, "opposite corner stays original red");
    assert.ok(
      pixel(width - 35, height - 35)[0] > 150,
      "bottom right stays original red",
    );
  });
}
