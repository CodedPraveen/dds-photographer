import assert from "node:assert/strict";
import test from "node:test";

import { isSameSiteOrigin } from "./is-same-origin.js";

const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;

test.afterEach(() => {
  if (originalSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
  else process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
});

test("accepts the configured same origin", () => {
  process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";

  assert.equal(isSameSiteOrigin("http://localhost:3000"), true);
});

test("rejects a different origin", () => {
  process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";

  assert.equal(isSameSiteOrigin("https://example.com"), false);
});

test("rejects a missing origin", () => {
  process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";

  assert.equal(isSameSiteOrigin(undefined), false);
});

test("rejects a malformed origin", () => {
  process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";

  assert.equal(isSameSiteOrigin("not an origin"), false);
});

test("rejects when production configuration is missing", () => {
  delete process.env.NEXT_PUBLIC_SITE_URL;

  assert.equal(isSameSiteOrigin("http://localhost:3000"), false);
});
