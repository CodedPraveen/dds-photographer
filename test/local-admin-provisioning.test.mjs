import assert from "node:assert/strict";
import test from "node:test";

import {
  findNormalizedLocalAdmin,
  hasApprovedLocalAdminCreation,
  LOCAL_ADMIN_EMAIL,
  validateLocalAdminPassword,
} from "../src/features/admin/server/local-admin-provisioning.mjs";

test("local admin provisioning targets the supplied Gmail address", () => {
  assert.equal(LOCAL_ADMIN_EMAIL, "bishnoipraveen8809@gmail.com");
  assert.deepEqual(
    findNormalizedLocalAdmin([
      { email: "other@example.com", isActive: true },
      { email: " BISHNOIPRAVEEN8809@GMAIL.COM ", isActive: false },
    ]),
    { email: " BISHNOIPRAVEEN8809@GMAIL.COM ", isActive: false },
  );
  assert.equal(
    findNormalizedLocalAdmin([{ email: "other@example.com", isActive: true }]),
    null,
  );
});

test("local admin password validation is local and confirmation-based", () => {
  assert.match(
    validateLocalAdminPassword("short", "short"),
    /at least 12 characters/,
  );
  assert.match(
    validateLocalAdminPassword("a-secure-local-password", "different"),
    /do not match/,
  );
  assert.equal(
    validateLocalAdminPassword(
      "a-secure-local-password",
      "a-secure-local-password",
    ),
    null,
  );
});

test("account creation requires an explicit confirmation phrase", () => {
  assert.equal(hasApprovedLocalAdminCreation("CREATE LOCAL ADMIN"), true);
  assert.equal(hasApprovedLocalAdminCreation(" create local admin "), false);
  assert.equal(hasApprovedLocalAdminCreation("yes"), false);
});
