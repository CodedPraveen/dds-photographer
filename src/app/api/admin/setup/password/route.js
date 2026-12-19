import { NextResponse } from "next/server";

import { getActiveAdminSetupSession } from "@/features/admin/server/admin-setup-sessions.mjs";
import { hashPassword } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";

export async function POST(request) {
  const body = await request.json();
  const setupToken = String(body.setupToken || "");
  const password = String(body.password || "");
  if (!setupToken) return NextResponse.json({ error: "Setup session is required." }, { status: 400 });
  if (password.length < 12) return NextResponse.json({ error: "Password must be at least 12 characters." }, { status: 400 });

  const session = await getActiveAdminSetupSession(prisma, setupToken);
  if (!session || session.status !== "PASSWORD_PENDING") return NextResponse.json({ error: "Setup session is invalid or expired." }, { status: 410 });

  const admin = await prisma.$transaction(async (tx) => {
    const existing = await tx.adminUser.findUnique({ where: { email: session.invitation.inviteeEmail } });
    if (existing) throw new Error("An account already exists for this email.");
    const created = await tx.adminUser.create({
      data: {
        email: session.invitation.inviteeEmail,
        passwordHash: await hashPassword(password),
        role: session.invitation.role,
        isActive: false,
      },
    });
    await tx.adminSetupSession.update({ where: { id: session.id }, data: { adminId: created.id, passwordHash: created.passwordHash, status: "MFA_PENDING" } });
    await tx.adminInvitation.update({ where: { id: session.invitation.id }, data: { status: "ACCEPTED", acceptedAdminId: created.id, acceptedAt: new Date() } });
    await tx.adminAuditEvent.create({ data: { adminId: created.id, action: "admin.password_setup", targetId: created.id } });
    return created;
  });
  return NextResponse.json({ ok: true, adminId: admin.id, next: "/admin/setup/mfa" });
}
