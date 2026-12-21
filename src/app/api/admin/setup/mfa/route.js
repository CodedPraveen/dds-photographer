import { NextResponse } from "next/server";
import QRCode from "qrcode";

import { getActiveAdminSetupSession } from "@/features/admin/server/admin-setup-sessions.mjs";
import { audit } from "@/features/admin/server/auth";
import { buildTotpProvisioningUri } from "@/features/admin/server/mfa-enrollment.mjs";
import { prisma } from "@/features/admin/server/prisma";
import { createTotpSecret, verifyTotp } from "@/features/admin/server/totp.mjs";
import { decryptTotpSecret, encryptTotpSecret } from "@/features/admin/server/totp-secrets.mjs";

async function resolveSession(setupToken) {
  const session = await getActiveAdminSetupSession(prisma, setupToken);
  if (!session || session.status !== "MFA_PENDING" || !session.adminId) return null;
  return session;
}

export async function GET(request) {
  const setupToken = new URL(request.url).searchParams.get("setupToken") || "";
  const session = await resolveSession(setupToken);
  if (!session) return NextResponse.json({ error: "MFA setup session is invalid or expired." }, { status: 410 });
  const admin = await prisma.adminUser.findUnique({ where: { id: session.adminId } });
  if (!admin) return NextResponse.json({ error: "Admin account not found." }, { status: 404 });
  let secret = admin.totpSecretEncrypted ? decryptTotpSecret(admin.totpSecretEncrypted) : null;
  if (!secret) {
    secret = createTotpSecret();
    await prisma.adminUser.update({ where: { id: admin.id }, data: { totpSecretEncrypted: encryptTotpSecret(secret), totpSecret: null } });
  }
  const provisioningUri = buildTotpProvisioningUri({ secret, email: admin.email });
  return NextResponse.json({ email: admin.email, provisioningUri, qrDataUrl: await QRCode.toDataURL(provisioningUri, { margin: 2, width: 240 }) });
}

export async function POST(request) {
  const body = await request.json();
  const session = await resolveSession(String(body.setupToken || ""));
  if (!session) return NextResponse.json({ error: "MFA setup session is invalid or expired." }, { status: 410 });
  const admin = await prisma.adminUser.findUnique({ where: { id: session.adminId } });
  if (!admin?.totpSecretEncrypted) return NextResponse.json({ error: "Generate the authenticator setup QR code first." }, { status: 400 });
  const valid = verifyTotp(decryptTotpSecret(admin.totpSecretEncrypted), String(body.code || ""));
  if (!valid) return NextResponse.json({ error: "Invalid authenticator code." }, { status: 400 });
  await prisma.$transaction(async (tx) => {
    await tx.adminUser.update({ where: { id: admin.id }, data: { isActive: true } });
    await tx.adminSetupSession.update({ where: { id: session.id }, data: { status: "COMPLETED", completedAt: new Date() } });
    await tx.adminInvitation.update({ where: { id: session.invitation.id }, data: { status: "ACCEPTED", acceptedAdminId: admin.id, acceptedAt: new Date() } });
    await tx.adminAuditEvent.create({ data: { adminId: admin.id, action: "admin.mfa_enrollment_complete", targetId: admin.id } });
  });
  await audit(admin.id, "admin.account.activated", admin.id, null);
  return NextResponse.json({ ok: true, next: "/admin/login", email: admin.email, role: admin.role });
}
