import assert from "node:assert/strict";
import { test } from "node:test";

import { acceptsMutationOrigin } from "./request-origin.mjs";

const sameOrigin = (origin) => origin === "https://studio.example";

test("accepts a matching Origin or browser same-origin fetch", () => {
  assert.equal(acceptsMutationOrigin("https://studio.example", undefined, sameOrigin), true);
  assert.equal(acceptsMutationOrigin(undefined, "same-origin", sameOrigin), true);
});

test("rejects mismatched, cross-site, and missing request provenance", () => {
  assert.equal(acceptsMutationOrigin("https://attacker.example", "same-origin", sameOrigin), false);
  assert.equal(acceptsMutationOrigin(undefined, "cross-site", sameOrigin), false);
  assert.equal(acceptsMutationOrigin(undefined, undefined, sameOrigin), false);
});
