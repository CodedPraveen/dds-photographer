import assert from "node:assert/strict";
import test from "node:test";

import {
  getAdjacentMatchIndex,
  getDownloadFilename,
} from "../src/features/private-gallery/components/photo-results-ui.mjs";

test("lightbox navigation stays within the matched-photo list", () => {
  assert.equal(getAdjacentMatchIndex(0, 3, -1), null);
  assert.equal(getAdjacentMatchIndex(0, 3, 1), 1);
  assert.equal(getAdjacentMatchIndex(2, 3, 1), null);
  assert.equal(getAdjacentMatchIndex(2, 3, -1), 1);
});

test("download filenames use stable gallery-photo numbering and safe extensions", () => {
  assert.equal(getDownloadFilename(0, "image/jpeg"), "gallery-photo-01.jpg");
  assert.equal(getDownloadFilename(1, "image/png"), "gallery-photo-02.png");
  assert.equal(getDownloadFilename(2, "application/octet-stream"), "gallery-photo-03.jpg");
});
