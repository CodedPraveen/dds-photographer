import { redirect } from "next/navigation";

import { AdminPageIcon } from "@/features/admin/components/AdminPageIcon";
import { SecurityForm } from "@/features/admin/components/SecurityForm";
import { requireAdmin } from "@/features/admin/server/auth";

export default async function SecurityPage() {
  const admin = await requireAdmin();
  if (admin.role !== "MASTER_ADMIN") redirect("/admin");
  return (
    <main className="admin-security-page">
      <header className="admin-security-hero">
        <div className="admin-security-hero-icon">
          <AdminPageIcon name="shield" size={42} />
        </div>
        <div>
          <h1>Security &amp; Account Protection</h1>
          <p>Keep your administrator account safe and secure.</p>
        </div>
      </header>
      <section className="admin-security-card">
        <div className="admin-security-heading">
          <span>
            <AdminPageIcon name="shield" size={25} />
          </span>
          <div>
            <h2>Change Password</h2>
            <p>
              Update your account password to keep your administrator access
              secure.
            </p>
          </div>
        </div>
        <SecurityForm />
        <div className="admin-security-notice">
          <AdminPageIcon name="shield" size={26} />
          <span>
            Your password is securely protected. Keep your credentials private
            and secure.
          </span>
        </div>
      </section>
    </main>
  );
}
