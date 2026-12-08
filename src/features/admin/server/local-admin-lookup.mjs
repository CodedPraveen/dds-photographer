const VERIFIED_LOCAL_DATABASE = Object.freeze({
  hostname: "127.0.0.1",
  port: "15432",
  database: "dds_photographer",
});

export function assertVerifiedLocalAdminDatabase({ nodeEnv, databaseUrl }) {
  if (nodeEnv !== "development") {
    throw new Error(
      "Local admin lookup is available only when NODE_ENV=development.",
    );
  }

  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL URL.");
  }

  const database = parsed.pathname.replace(/^\//, "");
  if (
    !["postgres:", "postgresql:"].includes(parsed.protocol) ||
    parsed.hostname !== VERIFIED_LOCAL_DATABASE.hostname ||
    parsed.port !== VERIFIED_LOCAL_DATABASE.port ||
    database !== VERIFIED_LOCAL_DATABASE.database
  ) {
    throw new Error(
      "Local admin lookup requires DATABASE_URL to target 127.0.0.1:15432/dds_photographer.",
    );
  }

  return { ...VERIFIED_LOCAL_DATABASE };
}

export function maskAdminEmail(email) {
  const [localPart, domain] = String(email).split("@", 2);
  if (!localPart || !domain) return "***";
  const visibleLength = Math.min(2, Math.max(1, localPart.length - 1));
  return `${localPart.slice(0, visibleLength)}***@${domain}`;
}

export function formatLocalAdminAccounts(accounts) {
  return accounts.map((account, index) => ({
    displayNumber: index + 1,
    maskedEmail: maskAdminEmail(account.email),
    status: account.isActive ? "active" : "inactive",
  }));
}

export function selectLocalAdmin(accounts, input) {
  if (!/^\d+$/.test(String(input).trim())) return null;
  const displayNumber = Number(String(input).trim());
  if (!Number.isSafeInteger(displayNumber) || displayNumber < 1) return null;
  const account = accounts[displayNumber - 1];
  if (!account) return null;
  return { account, displayNumber };
}
