import assert from "node:assert/strict";
import test from "node:test";

import { isGalleryMediaDeliverable } from "./media-availability.js";

test("only READY media without a Trash record is deliverable", () => {
  assert.equal(
    isGalleryMediaDeliverable({ storageStatus: "READY", trash: null }),
    true,
  );
  assert.equal(
    isGalleryMediaDeliverable({ storageStatus: "PENDING", trash: null }),
    false,
  );
  assert.equal(
    isGalleryMediaDeliverable({ storageStatus: "DELETING", trash: null }),
    false,
  );
  assert.equal(
    isGalleryMediaDeliverable({
      storageStatus: "READY",
      trash: { status: "ACTIVE" },
    }),
    false,
  );
  assert.equal(
    isGalleryMediaDeliverable({ storageKey: "development/cover" }),
    true,
  );
  assert.equal(
    isGalleryMediaDeliverable({
      storageKey: "development/cover",
      storageStatus: "DELETING",
    }),
    false,
  );
  assert.equal(
    isGalleryMediaDeliverable({
      storageKey: "development/cover",
      storageStatus: "FAILED",
    }),
    false,
  );
  assert.equal(
    isGalleryMediaDeliverable({
      storageKey: "development/cover",
      trash: { status: "ACTIVE" },
    }),
    false,
  );
  assert.equal(isGalleryMediaDeliverable(null), false);
});
