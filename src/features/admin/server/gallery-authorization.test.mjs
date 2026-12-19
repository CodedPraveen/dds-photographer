import assert from "node:assert/strict";
import test from "node:test";

import { assertCanManageGallery, canManageGallery } from "./gallery-authorization.mjs";

const owned = { createdByAdminId: "admin-1" };
const other = { createdByAdminId: "admin-2" };

test("normal Admin can manage only their own gallery", () => {
  const admin = { id: "admin-1", role: "ADMIN" };
  assert.equal(canManageGallery(admin, owned), true);
  assert.equal(canManageGallery(admin, other), false);
  assert.doesNotThrow(() => assertCanManageGallery(admin, owned));
  assert.throws(() => assertCanManageGallery(admin, other), /only manage galleries you created/);
});

test("Master Admin can manage every gallery", () => {
  const master = { id: "master-1", role: "MASTER_ADMIN" };
  assert.equal(canManageGallery(master, owned), true);
  assert.equal(canManageGallery(master, other), true);
  assert.doesNotThrow(() => assertCanManageGallery(master, other));
});

test("missing identity cannot manage a gallery", () => {
  assert.equal(canManageGallery(null, owned), false);
  assert.throws(() => assertCanManageGallery(null, owned), /only manage galleries you created/);
});
