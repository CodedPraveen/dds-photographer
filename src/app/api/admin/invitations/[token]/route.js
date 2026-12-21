import { createHash } from "node:crypto";

import { NextResponse } from "next/server";

import { assertInvitationAcceptable } from "@/features/admin/server/admin-management.mjs";
import { createAdminSetupSession } from "@/features/admin/server/admin-setup-sessions.mjs";
import { prisma } from "@/features/admin/server/prisma";

async function getInvitation(token) {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  return prisma.adminInvitation.findUnique({ where: { tokenHash }, select: { inviteeEmail: true, role: true, status: true, expiresAt: true } });
}

export async function GET(request, { params }) {
  const { token } = await params;
  const invitation = await getInvitation(token);
  try { assertInvitationAcceptable(invitation); } catch (error) { return NextResponse.json({ error: error.message }, { status: 410 }); }
  return NextResponse.json({ invitation });
}

export async function POST(request, { params }) {
  const { token } = await params;
  await request.json();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const invitation = await prisma.adminInvitation.findUnique({ where: { tokenHash } });
  try { assertInvitationAcceptable(invitation); } catch (error) { return NextResponse.json({ error: error.message }, { status: 410 }); }
  const setupToken = await prisma.$transaction((tx) => createAdminSetupSession(tx, invitation.id));
  return NextResponse.json({ ok: true, setupToken, next: "/admin/invitations/setup" });
}
