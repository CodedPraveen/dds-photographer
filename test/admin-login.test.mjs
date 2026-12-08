import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import {
  authenticateAdmin,
  establishAdminSession,
  normalizeLoginEmail,
} from "../src/features/admin/server/login-auth.mjs";
import {
  createTotpSecret,
  verifyTotp,
} from "../src/features/admin/server/totp.mjs";

function codeFor(secret, now) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const character of secret) {
    bits += alphabet.indexOf(character).toString(2).padStart(5, "0");
  }
  const key = Buffer.from(
    Array.from({ length: Math.floor(bits.length / 8) }, (_, index) =>
      parseInt(bits.slice(index * 8, index * 8 + 8), 2),
    ),
  );
  const data = Buffer.alloc(8);
  data.writeBigUInt64BE(BigInt(Math.floor(now / 30_000)));
  const digest = createHmac("sha1", key).update(data).digest();
  const offset = digest[digest.length - 1] & 15;
  return String(
    (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000,
  ).padStart(6, "0");
}

function dependencies({ secret, passwordOk = true } = {}) {
  const admin = {
    id: "admin-1",
    passwordHash: "test-hash",
    totpSecret: secret,
  };
  return {
    admin,
    prisma: { adminUser: { findUnique: async () => admin } },
    verifyPassword: async () => passwordOk,
    getAdminTotpSecret: (record) => record.totpSecret,
    verifyTotp,
  };
}

test("login normalizes the email field and accepts a correct password plus current TOTP", async () => {
  const now = 1_735_689_600_000;
  const secret = createTotpSecret();
  const result = await authenticateAdmin({
    ...dependencies({ secret }),
    email: normalizeLoginEmail(" Admin@Example.COM "),
    password: "correct-password",
    code: codeFor(secret, now),
    now,
  });
  assert.deepEqual(result, { ok: true, admin: result.admin });
});

test("incorrect passwords fail before TOTP verification", async () => {
  const secret = createTotpSecret();
  const result = await authenticateAdmin({
    ...dependencies({ secret, passwordOk: false }),
    email: "admin@example.com",
    password: "wrong-password",
    code: "000000",
    now: 1_735_689_600_000,
  });
  assert.deepEqual(result, { ok: false, reason: "invalid-password" });
});

test("invalid and expired TOTP codes fail while the adjacent clock step is accepted", async () => {
  const now = 1_735_689_600_000;
  const secret = createTotpSecret();
  const deps = dependencies({ secret });
  const invalid = await authenticateAdmin({
    ...deps,
    email: "admin@example.com",
    password: "correct-password",
    code: "000000",
    now,
  });
  const expired = await authenticateAdmin({
    ...deps,
    email: "admin@example.com",
    password: "correct-password",
    code: codeFor(secret, now - 60_000),
    now,
  });
  const adjacent = await authenticateAdmin({
    ...deps,
    email: "admin@example.com",
    password: "correct-password",
    code: codeFor(secret, now - 30_000),
    now,
  });
  assert.deepEqual(invalid, { ok: false, reason: "invalid-totp" });
  assert.deepEqual(expired, { ok: false, reason: "invalid-totp" });
  assert.equal(adjacent.ok, true);
});

test("missing MFA secret fails closed without bypassing MFA", async () => {
  const result = await authenticateAdmin({
    ...dependencies(),
    email: "admin@example.com",
    password: "correct-password",
    code: "000000",
    getAdminTotpSecret: () => {
      throw new Error("missing test-only secret");
    },
    now: 1_735_689_600_000,
  });
  assert.deepEqual(result, { ok: false, reason: "totp-secret-unavailable" });
});

test("successful authentication creates the admin session and audit event", async () => {
  const calls = [];
  const result = await establishAdminSession({
    admin: { id: "admin-1" },
    createAdminSession: async (adminId) => calls.push(["session", adminId]),
    audit: async (...args) => calls.push(["audit", ...args]),
  });
  assert.deepEqual(result, { ok: true });
  assert.deepEqual(calls, [
    ["session", "admin-1"],
    ["audit", "admin-1", "admin.login", null, null],
  ]);
});
