import assert from "node:assert/strict";
import test from "node:test";

import {
  getFaceSearchAccessError,
  isValidSelfieFile,
  mapCurrentGalleryMatches,
  MAX_SELFIE_SIZE,
} from "../src/features/private-gallery/server/find-my-photos-contract.mjs";

const gallery = { id: "new-cuid-gallery", accessMode: "FACE_SEARCH" };
const visitor = { id: "visitor-1" };

test("face-search access requires an authorized visitor and active development gallery", () => {
  assert.deepEqual(
    getFaceSearchAccessError({ gallery: null, visitor, localEnabled: true }),
    { status: 404, error: "Gallery unavailable." },
  );
  assert.deepEqual(
    getFaceSearchAccessError({ gallery, visitor: null, localEnabled: true }),
    { status: 401, error: "Gallery access required." },
  );
  assert.deepEqual(
    getFaceSearchAccessError({
      gallery,
      visitor,
      localEnabled: false,
      developmentEligible: true,
    }),
    { status: 403, error: "Face search is unavailable." },
  );
});

test("search access requires separate consent and withdrawal leaves it blocked", () => {
  const blocked = getFaceSearchAccessError({
    gallery,
    visitor,
    localEnabled: true,
    requireConsent: true,
    consent: null,
    developmentEligible: true,
  });
  assert.deepEqual(blocked, {
    status: 403,
    error: "Separate face-search consent is required.",
  });
  assert.equal(
    getFaceSearchAccessError({
      gallery,
      visitor,
      localEnabled: true,
      requireConsent: true,
      consent: { active: true },
      developmentEligible: true,
    }),
    null,
  );
});

test("selfie contract accepts supported files through the server limit", () => {
  const file = {
    type: "image/png",
    size: MAX_SELFIE_SIZE,
    arrayBuffer: async () => new ArrayBuffer(1),
  };
  assert.equal(isValidSelfieFile(file), true);
  assert.equal(
    isValidSelfieFile({ ...file, size: MAX_SELFIE_SIZE + 1 }),
    false,
  );
  assert.equal(isValidSelfieFile({ ...file, type: "image/gif" }), false);
  assert.equal(isValidSelfieFile({ ...file, size: 0 }), false);
  assert.equal(isValidSelfieFile(null), false);
});

test("search results resolve only mapped current gallery media", () => {
  const result = mapCurrentGalleryMatches({
    galleryId: gallery.id,
    result: {
      gallery_id: gallery.id,
      model: { id: "sface", version: "2021dec" },
      matches: [{ media_id: "python-1", media_revision: 2 }],
    },
    mappings: [
      {
        pythonMediaId: "python-1",
        pythonGalleryId: gallery.id,
        mediaId: "media-1",
        mediaRevision: 2,
      },
    ],
    media: [
      {
        id: "media-1",
        galleryId: gallery.id,
        storageStatus: "READY",
        trash: null,
        altText: "Reception",
        lifecycle: { galleryId: gallery.id, revision: 2, deleted: false },
      },
    ],
    selectMatches: ({ matches }) =>
      matches.map((match) => ({ id: match.mediaId, altText: "Reception" })),
  });
  assert.deepEqual(result, [{ id: "media-1", altText: "Reception" }]);
});
