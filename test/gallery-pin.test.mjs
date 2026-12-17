import assert from "node:assert/strict";
import test from "node:test";

import {
  GALLERY_PIN_POLICY,
  hashGalleryPin,
  validateGalleryPin,
} from "../src/features/private-gallery/server/gallery-pin-policy.mjs";

test("gallery PINs are exactly six digits", () => {
  assert.equal(validateGalleryPin("123456"), true);
  assert.equal(validateGalleryPin("12345"), false);
  assert.equal(validateGalleryPin("1234567"), false);
  assert.equal(validateGalleryPin("12a456"), false);
});

test("gallery PIN hashes never equal the raw PIN and verify with Argon2", async () => {
  const hash = await hashGalleryPin("123456");
  assert.notEqual(hash, "123456");
  const argon2 = await import("argon2");
  assert.equal(await argon2.default.verify(hash, "123456"), true);
  assert.equal(await argon2.default.verify(hash, "654321"), false);
});

test("throttle values are centralized and conservative pending policy approval", () => {
  assert.deepEqual(GALLERY_PIN_POLICY, {
    length: 6,
    maxFailures: 5,
    windowSeconds: 600,
    lockoutSeconds: 900,
  });
});
