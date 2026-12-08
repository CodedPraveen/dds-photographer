import assert from "node:assert/strict";
import test from "node:test";

import {
  assertVerifiedLocalAdminDatabase,
  formatLocalAdminAccounts,
  maskAdminEmail,
  selectLocalAdmin,
} from "../src/features/admin/server/local-admin-lookup.mjs";

test("local admin lookup accepts only the verified development database", () => {
  assert.deepEqual(
    assertVerifiedLocalAdminDatabase({
      nodeEnv: "development",
      databaseUrl:
        "postgresql://local-user:local-password@127.0.0.1:15432/dds_photographer",
    }),
    { hostname: "127.0.0.1", port: "15432", database: "dds_photographer" },
  );

  for (const databaseUrl of [
    "postgresql://local-user:local-password@localhost:15432/dds_photographer",
    "postgresql://local-user:local-password@127.0.0.1:5432/dds_photographer",
    "postgresql://local-user:local-password@127.0.0.1:15432/other_database",
    "postgresql://local-user:local-password@db.example.test:5432/dds_photographer",
  ]) {
    assert.throws(
      () =>
        assertVerifiedLocalAdminDatabase({
          nodeEnv: "development",
          databaseUrl,
        }),
      /127\.0\.0\.1:15432\/dds_photographer/,
    );
  }

  assert.throws(
    () =>
      assertVerifiedLocalAdminDatabase({
        nodeEnv: "production",
        databaseUrl:
          "postgresql://local-user:local-password@127.0.0.1:15432/dds_photographer",
      }),
    /NODE_ENV=development/,
  );
});

test("admin accounts are numbered, masked, and reduced to safe status fields", () => {
  assert.equal(maskAdminEmail("praveen@gmail.com"), "pr***@gmail.com");
  assert.deepEqual(
    formatLocalAdminAccounts([
      { email: "praveen@gmail.com", isActive: true, passwordHash: "hidden" },
      { email: "admin@example.com", isActive: false, totpSecret: "hidden" },
    ]),
    [
      { displayNumber: 1, maskedEmail: "pr***@gmail.com", status: "active" },
      {
        displayNumber: 2,
        maskedEmail: "ad***@example.com",
        status: "inactive",
      },
    ],
  );
});

test("account selection accepts only a displayed number", () => {
  const accounts = [
    { email: "one@example.com", isActive: true },
    { email: "two@example.com", isActive: true },
  ];
  assert.deepEqual(selectLocalAdmin(accounts, " 2 "), {
    account: accounts[1],
    displayNumber: 2,
  });
  assert.equal(selectLocalAdmin(accounts, "0"), null);
  assert.equal(selectLocalAdmin(accounts, "3"), null);
  assert.equal(selectLocalAdmin(accounts, "two"), null);
});
