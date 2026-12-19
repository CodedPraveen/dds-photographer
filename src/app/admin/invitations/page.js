import { redirect } from "next/navigation";

import { AdminInvitationManager } from "@/features/admin/components/AdminInvitationManager";
import { requireAdmin } from "@/features/admin/server/auth";

export default async function InvitationsPage() {
  const admin = await requireAdmin();
  if (admin.role !== "MASTER_ADMIN") redirect("/admin");
  return <main className="admin-page"><AdminInvitationManager /></main>;
}
