import { redirect } from "next/navigation";

import { AdminAccountManager } from "@/features/admin/components/AdminAccountManager";
import { requireAdmin } from "@/features/admin/server/auth";
export default async function AccountsPage() { const admin = await requireAdmin(); if (admin.role !== "MASTER_ADMIN") redirect("/admin"); return <AdminAccountManager />; }
