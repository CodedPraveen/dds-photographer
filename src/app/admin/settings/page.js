import Link from "next/link";

import StudioSettingsForm from "@/features/admin/components/StudioSettingsForm";
import { requireAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";

export default async function SettingsPage() {
  await requireAdmin();
  const settings = await prisma.studioSettings.findUnique({
    where: { id: 1 },
    select: {
      currentWatermark: { select: { id: true, position: true, scale: true } },
      displayName: true,
      contactText: true,
      logoObjectKey: true,
    },
  });
  const previewPhoto = await prisma.galleryMedia.findFirst({
    where: { storageStatus: "READY", trash: null },
    select: { id: true, galleryId: true },
    orderBy: { createdAt: "desc" },
  });
  return (
    <main className="admin-page">
      <header className="admin-page-header">
        <div>
          <h1>Settings</h1>
          <p>Workspace preferences and account controls.</p>
        </div>
      </header>
      <div className="admin-settings-grid">
        <section className="admin-card admin-settings-card">
          <h2>Browser preference</h2>
          <p>
            Use the sun or moon button in the header to change this
            browser&apos;s theme. The choice is stored in this browser.
          </p>
        </section>
        <section className="admin-card admin-settings-card">
          <h2>Account security</h2>
          <p>Password changes are saved through the protected Security page.</p>
          <Link href="/admin/security">Open Security</Link>
        </section>
        <StudioSettingsForm settings={settings} previewPhoto={previewPhoto} />
      </div>
    </main>
  );
}
