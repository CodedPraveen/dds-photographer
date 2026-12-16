import test from "node:test";
import assert from "node:assert/strict";

import { faceIndexingJobId } from "./face-indexing.mjs";

test("face indexing job IDs are stable per gallery, media version and model", () => {
  const input = {
    galleryId: "gallery-1",
    mediaVersionId: "version-2",
    modelId: "sface",
    modelVersion: "2021dec",
  };
  assert.equal(faceIndexingJobId(input), faceIndexingJobId(input));
  assert.notEqual(faceIndexingJobId(input), faceIndexingJobId({ ...input, mediaVersionId: "version-3" }));
});

test("face indexing job IDs reject incomplete scope", () => {
  assert.throws(
    () => faceIndexingJobId({ galleryId: "gallery-1", mediaVersionId: "", modelId: "sface", modelVersion: "2021dec" }),
    /mediaVersionId is required/,
  );
});
