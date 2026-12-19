import { NextResponse } from "next/server";

import { sendAdminInvitationEmail } from "@/features/admin/server/admin-invitation-email.mjs";
import { createAdminInvitation, normalizeAdminEmail } from "@/features/admin/server/admin-management.mjs";
import { audit,getCurrentAdmin } from "@/features/admin/server/auth";
import { createInvitationToken } from "@/features/admin/server/invitation-tokens.mjs";
import { prisma } from "@/features/admin/server/prisma";

export async function POST(request) {
  const admin = await getCurrentAdmin();
  if (!admin || admin.role !== "MASTER_ADMIN") return NextResponse.json({ error: "Master Admin access required." }, { status: 403 });
  const body = await request.json();
  const email = normalizeAdminEmail(body.email);
  const role = body.role === "MASTER_ADMIN" ? "MASTER_ADMIN" : "ADMIN";
  if (email === admin.email) return NextResponse.json({ error: "You cannot invite yourself." }, { status: 400 });
  const existing = await prisma.adminUser.findUnique({ where: { email } });
  if (existing) return NextResponse.json({ error: "An account already exists for this email." }, { status: 409 });
  const pending = await prisma.adminInvitation.findFirst({ where: { inviteeEmail: email, status: "PENDING", expiresAt: { gt: new Date() } } });
  if (pending) return NextResponse.json({ error: "A pending invitation already exists." }, { status: 409 });
  const { token, tokenHash } = createInvitationToken();
  const invitation = await prisma.$transaction((tx) => createAdminInvitation(tx, { inviterAdminId: admin.id, email, role, tokenHash }));
  try { await sendAdminInvitationEmail({ email, token }); } catch (error) {
    await prisma.adminInvitation.update({ where: { id: invitation.id }, data: { status: "REVOKED", revokedAt: new Date() } });
    return NextResponse.json({ error: error.message }, { status: 503 });
  }
  await audit(admin.id, "admin.invitation.create", invitation.id, { email, role });
  return NextResponse.json({ ok: true });
}
