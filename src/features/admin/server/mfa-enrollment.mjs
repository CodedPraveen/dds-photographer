import { verifyTotp } from "./totp.mjs";
import { encryptTotpSecret } from "./totp-secrets.mjs";

const LOCAL_DATABASE_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

export function assertLocalDevelopmentDatabase({ nodeEnv, databaseUrl }) {
  if (nodeEnv !== "development") {
    throw new Error(
      "MFA re-enrollment is available only when NODE_ENV=development.",
    );
  }

  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL must be a valid local PostgreSQL URL.");
  }

  if (
    !["postgres:", "postgresql:"].includes(parsed.protocol) ||
    !LOCAL_DATABASE_HOSTS.has(parsed.hostname)
  ) {
    throw new Error(
      "MFA re-enrollment requires a loopback PostgreSQL DATABASE_URL.",
    );
  }

  const database = parsed.pathname.replace(/^\//, "");
  if (!database) {
    throw new Error("DATABASE_URL must include a local database name.");
  }

  return {
    database,
    hostname: parsed.hostname,
    port: parsed.port || "5432",
  };
}

export function maskEmail(email) {
  const [localPart, domain] = String(email).split("@", 2);
  if (!localPart || !domain) return "***";
  return `${localPart[0]}***@${domain}`;
}

export function buildTotpProvisioningUri({
  secret,
  email,
  issuer = "DDS Photographer",
}) {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(email)}`;
  const query = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

export function verifyEnrollmentCode({ secret, code, now = Date.now() }) {
  return verifyTotp(secret, code, now);
}

export async function persistMfaEnrollment({
  prisma,
  adminId,
  secret,
  code,
  now = Date.now(),
}) {
  if (!verifyEnrollmentCode({ secret, code, now })) {
    return { ok: false, reason: "invalid-totp" };
  }

  const totpSecretEncrypted = encryptTotpSecret(secret);
  await prisma.$transaction(async (tx) => {
    await tx.adminUser.update({
      where: { id: adminId },
      data: { totpSecretEncrypted, totpSecret: null },
    });
    await tx.adminSession.updateMany({
      where: { adminId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  });

  return { ok: true };
}
