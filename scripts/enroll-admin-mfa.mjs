import nextEnv from "@next/env";
import { PrismaPg } from "@prisma/adapter-pg";

const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd(), true);

import { normalizeLoginEmail } from "../src/features/admin/server/login-auth.mjs";
import { renderMfaQr } from "../src/features/admin/server/mfa-display.mjs";
import {
  assertLocalDevelopmentDatabase,
  buildTotpProvisioningUri,
  maskEmail,
  persistMfaEnrollment,
} from "../src/features/admin/server/mfa-enrollment.mjs";
import { createTotpSecret } from "../src/features/admin/server/totp.mjs";
import { PrismaClient } from "../src/generated/prisma/index.js";

function askHidden(question) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("MFA enrollment requires an interactive terminal.");
  }

  return new Promise((resolve, reject) => {
    const input = process.stdin;
    let value = "";

    process.stdout.write(question);
    input.setEncoding("utf8");
    input.setRawMode(true);
    input.resume();

    function finish(error, result) {
      input.setRawMode(false);
      input.pause();
      input.removeListener("data", onData);
      process.stdout.write("\n");
      if (error) reject(error);
      else resolve(result);
    }

    function onData(chunk) {
      for (const character of chunk) {
        if (character === "\u0003") {
          finish(new Error("MFA enrollment cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          finish(null, value);
          return;
        }
        if (character === "\u007f") {
          value = value.slice(0, -1);
          continue;
        }
        if (value.length < 256) value += character;
      }
    }

    input.on("data", onData);
  });
}

async function main() {
  const database = assertLocalDevelopmentDatabase({
    nodeEnv: process.env.NODE_ENV,
    databaseUrl: process.env.DATABASE_URL,
  });
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });

  try {
    await prisma.$queryRaw`SELECT 1`;
    const email = normalizeLoginEmail(
      await askHidden("Existing admin email (input hidden): "),
    );
    const admin = await prisma.adminUser.findUnique({
      where: { email },
      select: { id: true, email: true, isActive: true },
    });

    if (!admin) throw new Error("No matching admin account was found.");
    if (!admin.isActive)
      throw new Error("The matching admin account is inactive.");

    console.log(`Found active local admin account: ${maskEmail(admin.email)}.`);
    console.log(
      `Verified loopback database: ${database.hostname}:${database.port}/${database.database}.`,
    );

    const secret = createTotpSecret();
    const provisioningUri = buildTotpProvisioningUri({
      secret,
      email: admin.email,
    });

    console.log("\nScan this QR code in Google Authenticator:\n");
    try {
      console.log(await renderMfaQr(provisioningUri));
    } catch {
      console.log("QR rendering was unavailable in this terminal.");
      console.log(
        "Use the manual setup key below in Google Authenticator as a time-based account:",
      );
      console.log(secret);
    }
    console.log(
      "\nThe existing MFA secret will remain unchanged until the new code verifies.",
    );

    const code = await askHidden(
      "Enter the current six-digit Google Authenticator code (input hidden): ",
    );
    const result = await persistMfaEnrollment({
      prisma,
      adminId: admin.id,
      secret,
      code,
    });

    if (!result.ok) {
      throw new Error("The code did not verify; existing MFA was not changed.");
    }

    console.log(
      `MFA enrollment verified for ${maskEmail(admin.email)}. Existing admin sessions were revoked.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  const message =
    error instanceof Error ? error.message : "MFA enrollment failed.";
  console.error(
    message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[database-url-redacted]"),
  );
  process.exitCode = 1;
});
