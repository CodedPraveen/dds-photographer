export function normalizeLoginEmail(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

export async function authenticateAdmin({
  prisma,
  email,
  password,
  code,
  verifyPassword,
  getAdminTotpSecret,
  verifyTotp,
  now,
}) {
  const admin = await prisma.adminUser.findUnique({ where: { email } });
  if (!admin) return { ok: false, reason: "admin-not-found" };

  if (!(await verifyPassword(admin.passwordHash, password))) {
    return { ok: false, reason: "invalid-password" };
  }

  let secret;
  try {
    secret = getAdminTotpSecret(admin);
  } catch {
    return { ok: false, reason: "totp-secret-unavailable" };
  }

  if (!verifyTotp(secret, code, now)) {
    return { ok: false, reason: "invalid-totp" };
  }

  return { ok: true, admin };
}

export async function establishAdminSession({
  admin,
  createAdminSession,
  audit,
}) {
  await createAdminSession(admin.id);
  await audit(admin.id, "admin.login", null, null);
  return { ok: true };
}
