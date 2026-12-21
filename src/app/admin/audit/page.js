import Link from "next/link";
import { redirect } from "next/navigation";

import { AdminPageIcon } from "@/features/admin/components/AdminPageIcon";
import { requireAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";

export default async function AuditPage() {
  const admin = await requireAdmin();
  if (admin.role !== "MASTER_ADMIN") redirect("/admin");
  const events = await prisma.adminAuditEvent.findMany({
    include: { admin: { select: { email: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return (
    <main className="admin-audit-page">
      <Link className="admin-audit-back" href="/admin">
        <AdminPageIcon name="document" size={18} /> Overview
      </Link>
      <header className="admin-audit-hero">
        <div className="admin-audit-hero-icon">
          <AdminPageIcon name="document" size={42} />
        </div>
        <div>
          <h1>Audit events</h1>
          <p>A detailed record of administrator actions and system events.</p>
        </div>
      </header>
      {events.length === 0 ? (
        <section className="admin-audit-card admin-audit-empty">
          No audit events recorded yet.
        </section>
      ) : (
        <section className="admin-audit-card admin-audit-table-wrap">
          <table className="admin-audit-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Admin</th>
                <th>Action</th>
                <th>Target</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td>
                    {event.createdAt.toLocaleString("en", {
                      dateStyle: "medium",
                      timeStyle: "medium",
                    })}
                  </td>
                  <td>{event.admin?.email || "Deleted admin"}</td>
                  <td>{event.action}</td>
                  <td>{event.targetId || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
