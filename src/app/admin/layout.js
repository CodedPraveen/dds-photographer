import "@/styles/admin.css";

import { AdminShell } from "@/features/admin/components/AdminShell";
import { getCurrentAdmin } from "@/features/admin/server/auth";

export const metadata = {
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function AdminLayout({ children }) {
  return <AdminLayoutContent>{children}</AdminLayoutContent>;
}

async function AdminLayoutContent({ children }) {
  const admin = await getCurrentAdmin();
  return <AdminShell role={admin?.role || null}>{children}</AdminShell>;
}

