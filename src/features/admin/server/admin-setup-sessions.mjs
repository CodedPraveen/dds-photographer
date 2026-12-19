import "server-only";

import { createHash, randomBytes } from "node:crypto";

const SETUP_TTL_MS = 30 * 60 * 1000;
export function hashSetupToken(token) { return createHash("sha256").update(token).digest("hex"); }
export async function createAdminSetupSession(tx, invitationId) {
  const token = randomBytes(32).toString("base64url");
  await tx.adminSetupSession.deleteMany({ where: { invitationId } });
  await tx.adminSetupSession.create({ data: { invitationId, tokenHash: hashSetupToken(token), expiresAt: new Date(Date.now() + SETUP_TTL_MS) } });
  return token;
}
export async function getActiveAdminSetupSession(prisma, token) {
  const session = await prisma.adminSetupSession.findUnique({ where: { tokenHash: hashSetupToken(token) }, include: { invitation: true } });
  if (!session || session.expiresAt <= new Date() || ["REVOKED", "COMPLETED"].includes(session.status)) return null;
  return session;
}
