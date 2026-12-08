import test from "node:test";
import assert from "node:assert/strict";

import {
  buildPhotoIndexingEvent,
  isPhotoIndexingEnabled,
  publishPhotoIndexingEvent,
} from "../src/features/private-gallery/server/photo-indexing-boundary.mjs";
import { buildGalleryUrl } from "../src/features/private-gallery/server/gallery-link.mjs";

test("gallery URLs encode signed tokens as one path segment", () => {
  assert.equal(
    buildGalleryUrl("signed/token?with spaces", "https://example.test"),
    "https://example.test/gallery/signed%2Ftoken%3Fwith%20spaces",
  );
});

test("photo indexing remains disabled and does not publish work", () => {
  assert.equal(isPhotoIndexingEnabled(), false);
  assert.deepEqual(publishPhotoIndexingEvent({}), {
    accepted: false,
    disabled: true,
    reason: "Photo indexing is disabled.",
  });
});

test("indexing events require gallery-scoped revision and idempotency data", () => {
  assert.throws(() => buildPhotoIndexingEvent({ galleryId: "g1" }), /required/);
  const event = buildPhotoIndexingEvent({
    galleryId: "g1",
    mediaId: "m1",
    mediaRevision: "v2",
    eventType: "replaced",
    idempotencyKey: "g1:m1:v2:replaced",
  });
  assert.deepEqual(event, {
    galleryId: "g1",
    mediaId: "m1",
    mediaRevision: "v2",
    eventType: "replaced",
    idempotencyKey: "g1:m1:v2:replaced",
    featureEnabled: false,
  });
});
