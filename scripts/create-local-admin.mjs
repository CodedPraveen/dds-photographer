import readline from "node:readline/promises";

import nextEnv from "@next/env";
import { PrismaPg } from "@prisma/adapter-pg";
import argon2 from "argon2";

const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd(), true);

import {
  assertVerifiedLocalAdminDatabase,
  maskAdminEmail,
} from "../src/features/admin/server/local-admin-lookup.mjs";
import {
  findNormalizedLocalAdmin,
  hasApprovedLocalAdminCreation,
  LOCAL_ADMIN_EMAIL,
  validateLocalAdminPassword,
} from "../src/features/admin/server/local-admin-provisioning.mjs";
import { PrismaClient } from "../src/generated/prisma/index.js";

function askHidden(question) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("Local admin creation requires an interactive terminal.");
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
          finish(new Error("Local admin creation cancelled."));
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
  const database = assertVerifiedLocalAdminDatabase({
    nodeEnv: process.env.NODE_ENV,
    databaseUrl: process.env.DATABASE_URL,
  });
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  let interfaceInstance;

  try {
    await prisma.$queryRaw`SELECT 1`;
    const accounts = await prisma.adminUser.findMany({
      select: { email: true, isActive: true },
    });
    const existing = findNormalizedLocalAdmin(accounts);

    console.log(
      `Verified local database: ${database.hostname}:${database.port}/${database.database}.`,
    );
    if (existing) {
      console.log(
        `A local admin matching ${maskAdminEmail(LOCAL_ADMIN_EMAIL)} already exists (${existing.isActive ? "active" : "inactive"}).`,
      );
      console.log("No admin records were modified.");
      return;
    }

    console.log(
      `No local admin matching ${maskAdminEmail(LOCAL_ADMIN_EMAIL)} exists.`,
    );
    const password = await askHidden(
      "New local development password (input hidden): ",
    );
    const confirmation = await askHidden(
      "Confirm local development password (input hidden): ",
    );
    const passwordError = validateLocalAdminPassword(password, confirmation);
    if (passwordError) throw new Error(passwordError);

    interfaceInstance = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    const approval = await interfaceInstance.question(
      'Type "CREATE LOCAL ADMIN" to create this local account: ',
    );
    if (!hasApprovedLocalAdminCreation(approval)) {
      throw new Error("Creation cancelled; no admin records were modified.");
    }

    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
    });
    await prisma.$transaction(async (tx) => {
      const currentAccounts = await tx.adminUser.findMany({
        select: { email: true, isActive: true },
      });
      if (findNormalizedLocalAdmin(currentAccounts)) {
        throw new Error(
          "A matching local admin appeared; no admin records were modified.",
        );
      }
      await tx.adminUser.create({
        data: {
          email: LOCAL_ADMIN_EMAIL,
          passwordHash,
          totpSecret: null,
          totpSecretEncrypted: null,
          isActive: true,
        },
      });
    });

    console.log(
      `Created local development admin ${maskAdminEmail(LOCAL_ADMIN_EMAIL)}.`,
    );
    console.log(
      "MFA remains required and is not configured yet. Run admin:enroll-mfa next.",
    );
  } finally {
    interfaceInstance?.close();
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  const message =
    error instanceof Error ? error.message : "Local admin creation failed.";
  console.error(
    message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[database-url-redacted]"),
  );
  process.exitCode = 1;
});
