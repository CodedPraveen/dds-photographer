import "@/styles/admin.css";

import { AdminShell } from "@/features/admin/components/AdminShell";

export const metadata = {
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function AdminLayout({ children }) {
  return <AdminShell>{children}</AdminShell>;
}

