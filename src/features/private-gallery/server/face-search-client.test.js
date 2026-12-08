import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";

import sharp from "sharp";

import {
  normalizeDevelopmentImage,
  SelfieDimensionsError,
} from "./face-search-client.mjs";

function chunkTypes(bytes) {
  const types = [];
  let offset = 8;
  while (offset < bytes.length) {
    const length = bytes.readUInt32BE(offset);
    types.push(bytes.toString("ascii", offset + 4, offset + 8));
    offset += length + 12;
  }
  return types;
}

test("normalization removes Sharp ancillary PNG chunks for strict face decoding", async () => {
  const source = await fs.readFile(
    "ai-service/evaluation/tests/fixtures/synthetic-portrait.png",
  );
  const normalized = await normalizeDevelopmentImage(source);

  const types = chunkTypes(normalized);
  assert.equal(types[0], "IHDR");
  assert.equal(types.at(-1), "IEND");
  assert.ok(types.includes("IDAT"));
  assert.ok(
    types.every(
      (type) => type === "IHDR" || type === "IDAT" || type === "IEND",
    ),
  );
  assert.equal(normalized[24], 8);
  assert.equal(normalized[25], 2);
  assert.equal(normalized[26], 0);
  assert.equal(normalized[27], 0);
  assert.equal(normalized[28], 0);
});

test("normalization enforces both dimension limits before sending a selfie", async () => {
  for (const [width, height] of [
    [4097, 64],
    [2001, 2000],
  ]) {
    const jpeg = await sharp({
      create: { width, height, channels: 3, background: "#808080" },
    })
      .jpeg()
      .toBuffer();

    await assert.rejects(
      normalizeDevelopmentImage(jpeg),
      SelfieDimensionsError,
    );
  }
});
