import { createHash } from "node:crypto";

import { NextResponse } from "next/server";

import { acceptAdminInvitation, assertInvitationAcceptable } from "@/features/admin/server/admin-management.mjs";
import { audit,hashPassword } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";

export async function POST(request, { params }) {
  const { token } = await params;
  const body = await request.json();
  const password = String(body.password || "");
  if (password.length < 12) return NextResponse.json({ error: "Password must be at least 12 characters." }, { status: 400 });
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const invitation = await prisma.adminInvitation.findUnique({ where: { tokenHash } });
  try { assertInvitationAcceptable(invitation); } catch (error) { return NextResponse.json({ error: error.message }, { status: 410 }); }
  const admin = await prisma.$transaction(async (tx) => {
    const created = await tx.adminUser.create({ data: { email: invitation.inviteeEmail, passwordHash: await hashPassword(password), role: invitation.role, isActive: true } });
    await acceptAdminInvitation(tx, { tokenHash, acceptedAdminId: created.id });
    await tx.adminAuditEvent.create({ data: { adminId: created.id, action: "admin.invitation.accept", targetId: created.id } });
    return created;
  });
  await audit(admin.id, "admin.account.created", admin.id, { role: admin.role });
  return NextResponse.json({ ok: true, adminId: admin.id, next: "/admin/invitations/mfa" });
}
