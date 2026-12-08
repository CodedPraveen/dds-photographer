import assert from "node:assert/strict";
import test from "node:test";

import { renderMfaQr } from "../src/features/admin/server/mfa-display.mjs";
import {
  assertLocalDevelopmentDatabase,
  buildTotpProvisioningUri,
  maskEmail,
  persistMfaEnrollment,
  verifyEnrollmentCode,
} from "../src/features/admin/server/mfa-enrollment.mjs";
import { createTotpSecret } from "../src/features/admin/server/totp.mjs";
import { decryptTotpSecret } from "../src/features/admin/server/totp-secrets.mjs";

test("MFA enrollment accepts only development loopback databases", () => {
  assert.deepEqual(
    assertLocalDevelopmentDatabase({
      nodeEnv: "development",
      databaseUrl: "postgresql://user:pass@127.0.0.1:15432/dds_photographer",
    }),
    { database: "dds_photographer", hostname: "127.0.0.1", port: "15432" },
  );
  assert.throws(
    () =>
      assertLocalDevelopmentDatabase({
        nodeEnv: "production",
        databaseUrl: "postgresql://user:pass@127.0.0.1:5432/dds_photographer",
      }),
    /development/,
  );
  assert.throws(
    () =>
      assertLocalDevelopmentDatabase({
        nodeEnv: "development",
        databaseUrl: "postgresql://user:pass@example.invalid/dds_photographer",
      }),
    /loopback/,
  );
});

test("provisioning URI is Google Authenticator compatible without exposing existing data", () => {
  const uri = buildTotpProvisioningUri({
    secret: "JBSWY3DPEHPK3PXP",
    email: "admin@example.com",
  });
  assert.match(uri, /^otpauth:\/\/totp\//);
  assert.match(uri, /secret=JBSWY3DPEHPK3PXP/);
  assert.match(uri, /issuer=DDS\+Photographer/);
  assert.equal(maskEmail("admin@example.com"), "a***@example.com");
});

test("MFA QR rendering uses a Windows-safe even margin", async () => {
  const output = await renderMfaQr(
    buildTotpProvisioningUri({
      secret: "JBSWY3DPEHPK3PXP",
      email: "admin@example.com",
    }),
  );
  assert.match(output, /[█▀▄]/);
});

test("QR rendering failure can be caught for manual setup fallback", async () => {
  await assert.rejects(
    () => renderMfaQr("redacted", () => {
      throw new RangeError("Invalid array length");
    }),
    /Invalid array length/,
  );
});

test("new code verifies with the login TOTP implementation", () => {
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  assert.equal(
    verifyEnrollmentCode({ secret, code: "287082", now: 59_000 }),
    true,
  );
  assert.equal(
    verifyEnrollmentCode({ secret, code: "000000", now: 59_000 }),
    false,
  );
});

test("invalid enrollment code never replaces the existing encrypted secret", async () => {
  const previousKey = process.env.ADMIN_TOTP_ENCRYPTION_KEY;
  process.env.ADMIN_TOTP_ENCRYPTION_KEY = "22".repeat(32);
  try {
    const updates = [];
    const prisma = {
      $transaction: async (callback) =>
        callback({
          adminUser: {
            update: async (args) => updates.push(["admin", args]),
          },
          adminSession: {
            updateMany: async (args) => updates.push(["sessions", args]),
          },
        }),
    };
    const result = await persistMfaEnrollment({
      prisma,
      adminId: "admin-1",
      secret: createTotpSecret(),
      code: "000000",
      now: 1_735_689_600_000,
    });
    assert.deepEqual(result, { ok: false, reason: "invalid-totp" });
    assert.deepEqual(updates, []);
  } finally {
    if (previousKey === undefined) delete process.env.ADMIN_TOTP_ENCRYPTION_KEY;
    else process.env.ADMIN_TOTP_ENCRYPTION_KEY = previousKey;
  }
});

test("verified enrollment stores only the encrypted secret and revokes sessions", async () => {
  const previousKey = process.env.ADMIN_TOTP_ENCRYPTION_KEY;
  process.env.ADMIN_TOTP_ENCRYPTION_KEY = "33".repeat(32);
  try {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    const updates = [];
    const prisma = {
      $transaction: async (callback) =>
        callback({
          adminUser: {
            update: async (args) => updates.push(["admin", args]),
          },
          adminSession: {
            updateMany: async (args) => updates.push(["sessions", args]),
          },
        }),
    };
    const result = await persistMfaEnrollment({
      prisma,
      adminId: "admin-1",
      secret,
      code: "287082",
      now: 59_000,
    });
    assert.deepEqual(result, { ok: true });
    assert.equal(updates[0][0], "admin");
    assert.equal(updates[0][1].data.totpSecret, null);
    assert.equal(
      decryptTotpSecret(updates[0][1].data.totpSecretEncrypted),
      secret,
    );
    assert.equal(updates[1][0], "sessions");
  } finally {
    if (previousKey === undefined) delete process.env.ADMIN_TOTP_ENCRYPTION_KEY;
    else process.env.ADMIN_TOTP_ENCRYPTION_KEY = previousKey;
  }
});
