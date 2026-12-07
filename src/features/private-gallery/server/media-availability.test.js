import assert from "node:assert/strict";
import test from "node:test";

import { isGalleryMediaDeliverable } from "./media-availability.js";

test("only READY media without a Trash record is deliverable", () => {
  assert.equal(isGalleryMediaDeliverable(null), false);
  assert.equal(isGalleryMediaDeliverable({}), false);
  assert.equal(
    isGalleryMediaDeliverable({ storageStatus: "READY", trash: null }),
    true,
  );
  for (const storageStatus of ["PENDING", "FAILED", "DELETING"]) {
    assert.equal(
      isGalleryMediaDeliverable({ storageStatus, trash: null }),
      false,
    );
  }
  assert.equal(
    isGalleryMediaDeliverable({ storageStatus: "READY", trash: {} }),
    false,
  );
});
