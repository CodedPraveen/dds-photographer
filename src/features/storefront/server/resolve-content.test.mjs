import assert from "node:assert/strict";
import { test } from "node:test";

import { resolveStorefrontContent } from "./resolve-content.mjs";

const content = {
  portfolio: Array.from({ length: 20 }, (_, index) => ({ id: `${index}`, mediaUrl: `/placeholder-${index}`, altText: "Placeholder", sortOrder: index + 1 })),
  about: { image: "/portrait-placeholder" },
  services: ["Wedding", "Portrait", "Event", "Commercial"].map((title) => ({ title, mediaUrl: "/service-placeholder" })),
};

test("empty, inactive and missing slots retain their individual placeholders", () => {
  const row = { id: "image-1", section: "PORTFOLIO", slotKey: "portfolio-2", isActive: true, updatedAt: new Date(0), altText: "Real photo", sortOrder: 4 };
  const resolved = resolveStorefrontContent(content, [row, { ...row, slotKey: "portfolio-3", isActive: false }]);
  assert.equal(resolved.portfolio[0].mediaUrl, "/placeholder-0");
  assert.equal(resolved.portfolio[1].mediaUrl, "/storefront-media/image-1?v=0&size=small");
  assert.equal(resolved.portfolio[1].largeMediaUrl, "/storefront-media/image-1?v=0");
  assert.equal(resolved.portfolio[2].mediaUrl, "/placeholder-2");
  assert.equal(resolved.about.image, "/portrait-placeholder");
  assert.equal(resolved.services[0].mediaUrl, "/service-placeholder");
  assert.equal(resolveStorefrontContent(content).hero[0].mediaUrl, "/placeholder-0");
});
