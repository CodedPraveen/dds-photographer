import readline from "node:readline/promises";

import nextEnv from "@next/env";
import { PrismaPg } from "@prisma/adapter-pg";

const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd(), true);

import {
  assertVerifiedLocalAdminDatabase,
  formatLocalAdminAccounts,
  maskAdminEmail,
  selectLocalAdmin,
} from "../src/features/admin/server/local-admin-lookup.mjs";
import { PrismaClient } from "../src/generated/prisma/index.js";

async function main() {
  const database = assertVerifiedLocalAdminDatabase({
    nodeEnv: process.env.NODE_ENV,
    databaseUrl: process.env.DATABASE_URL,
  });
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  const interfaceInstance = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    await prisma.$queryRaw`SELECT 1`;
    const accounts = await prisma.adminUser.findMany({
      select: { email: true, isActive: true },
    });
    const displayAccounts = formatLocalAdminAccounts(accounts);

    console.log(
      `Verified local database: ${database.hostname}:${database.port}/${database.database}.`,
    );
    console.log(`Found ${displayAccounts.length} local admin account(s):`);
    for (const account of displayAccounts) {
      console.log(
        `${account.displayNumber}. ${account.maskedEmail} — ${account.status}`,
      );
    }

    if (!accounts.length) {
      console.log("No local admin accounts are available for MFA enrollment.");
      return;
    }

    let selection = null;
    while (!selection) {
      const input = await interfaceInstance.question(
        `Select an account by number (1-${accounts.length}): `,
      );
      selection = selectLocalAdmin(accounts, input);
      if (!selection) {
        console.log("Enter one of the displayed account numbers.");
      }
    }

    const selected = displayAccounts[selection.displayNumber - 1];
    console.log(
      `Selected local admin #${selection.displayNumber}: ${maskAdminEmail(selection.account.email)} — ${selected.status}.`,
    );
    console.log("Lookup complete. No admin records were modified.");
  } finally {
    interfaceInstance.close();
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  const message =
    error instanceof Error ? error.message : "Local admin lookup failed.";
  console.error(
    message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[database-url-redacted]"),
  );
  process.exitCode = 1;
});
