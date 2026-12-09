import assert from "node:assert/strict";
import test from "node:test";

import {
  mergeGalleryMedia,
  upsertGalleryMediaItem,
} from "../src/features/admin/components/media-state.mjs";

function media(id, overrides = {}) {
  return {
    id,
    altText: "Gallery photo",
    mimeType: "image/jpeg",
    sizeBytes: 1024,
    isCover: false,
    storageStatus: "READY",
    trash: null,
    ...overrides,
  };
}

test("media refresh keeps loaded rows when a transient snapshot is empty", () => {
  const current = [media("one")];
  const merged = mergeGalleryMedia(current, []);

  assert.strictEqual(merged, current);
});

test("media refresh keeps local rows while merging the latest server state", () => {
  const current = [media("local"), media("one")];
  const incoming = [media("one", { sizeBytes: 2048 }), media("two")];
  const merged = mergeGalleryMedia(current, incoming);

  assert.deepEqual(
    merged.map((item) => item.id),
    ["one", "two", "local"],
  );
  assert.equal(merged[0].sizeBytes, 2048);
  assert.equal(merged[2].id, "local");
});

test("unchanged server media reuses the rendered array", () => {
  const current = [media("one")];
  const merged = mergeGalleryMedia(current, [media("one")]);

  assert.strictEqual(merged, current);
});

test("upload and replacement results update only the matching media row", () => {
  const current = [media("one"), media("two")];
  const replaced = upsertGalleryMediaItem(
    current,
    media("one", { sizeBytes: 4096 }),
  );

  assert.equal(replaced[0].sizeBytes, 4096);
  assert.strictEqual(replaced[1], current[1]);

  const withNewMedia = upsertGalleryMediaItem(replaced, media("three"));
  assert.deepEqual(
    withNewMedia.map((item) => item.id),
    ["one", "two", "three"],
  );
});
