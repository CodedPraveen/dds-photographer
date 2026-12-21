import { NextResponse } from "next/server";

import { changeAdminRoleOrActiveState } from "@/features/admin/server/admin-management.mjs";
import { audit, getCurrentAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";

async function requireMaster() {
  const admin = await getCurrentAdmin();
  return admin?.role === "MASTER_ADMIN" ? admin : null;
}
export async function GET() {
  const admin = await requireMaster();
  if (!admin)
    return NextResponse.json(
      { error: "Master Admin access required." },
      { status: 403 },
    );
  const accounts = await prisma.adminUser.findMany({
    select: {
      id: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ accounts });
}
export async function PATCH(request) {
  const actor = await requireMaster();
  if (!actor)
    return NextResponse.json(
      { error: "Master Admin access required." },
      { status: 403 },
    );
  const body = await request.json();
  if (!body.adminId || (body.role === undefined && body.isActive === undefined))
    return NextResponse.json(
      { error: "Account change is incomplete." },
      { status: 400 },
    );
  if (body.role !== undefined && !["ADMIN", "MASTER_ADMIN"].includes(body.role))
    return NextResponse.json(
      { error: "Unsupported administrator role." },
      { status: 400 },
    );
  if (body.isActive !== undefined && typeof body.isActive !== "boolean")
    return NextResponse.json(
      { error: "Account status must be boolean." },
      { status: 400 },
    );
  try {
    const updated = await prisma.$transaction((tx) =>
      changeAdminRoleOrActiveState(tx, {
        adminId: body.adminId,
        role: body.role,
        isActive: body.isActive,
      }),
    );
    await audit(actor.id, "admin.account.update", updated.id, {
      role: updated.role,
      isActive: updated.isActive,
    });
    return NextResponse.json({
      account: {
        id: updated.id,
        email: updated.email,
        role: updated.role,
        isActive: updated.isActive,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}
