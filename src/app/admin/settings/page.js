import Link from "next/link";

import { requireAdmin } from "@/features/admin/server/auth";

export default async function SettingsPage() {
  await requireAdmin();
  return <main className="admin-page"><header className="admin-page-header"><div><h1>Settings</h1><p>Workspace preferences and account controls.</p></div></header><div className="admin-settings-grid"><section className="admin-card"><h2>Browser preference</h2><p>Use the sun or moon button in the header to change this browser&apos;s theme. The choice is stored in this browser.</p></section><section className="admin-card"><h2>Account security</h2><p>Password changes are saved through the protected Security page.</p><Link href="/admin/security">Open Security</Link></section><section className="admin-card"><h2>Studio settings</h2><p>Persistent studio settings are currently unavailable.</p></section></div></main>;
}
