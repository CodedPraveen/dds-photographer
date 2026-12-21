import { redirect } from "next/navigation";

import { AdminPageIcon } from "@/features/admin/components/AdminPageIcon";
import { requireAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";

export default async function StoragePage() {
  const admin = await requireAdmin();
  if (admin.role !== "MASTER_ADMIN") redirect("/admin");
  const records = await prisma.galleryMedia.groupBy({
    by: ["storageProvider", "mimeType"],
    _count: { _all: true },
    _sum: { sizeBytes: true },
  });
  const recordedFiles = records.reduce(
    (total, row) => total + row._count._all,
    0,
  );
  return (
    <main className="admin-storage-page">
      <header className="admin-storage-hero">
        <div className="admin-storage-hero-icon">
          <AdminPageIcon name="database" size={42} />
        </div>
        <div>
          <h1>Storage</h1>
          <p>Metadata recorded for gallery media.</p>
        </div>
      </header>
      <section className="admin-storage-card admin-storage-summary">
        <AdminPageIcon name="info" size={34} />
        <div>
          <h2>Recorded files</h2>
          <strong>{recordedFiles} media records</strong>
          <p>
            Provider health and actual stored bytes are unavailable. Sizes below
            reflect recorded metadata only. Records without size metadata are
            excluded from byte totals.
          </p>
        </div>
      </section>
      <section className="admin-storage-card admin-storage-table-card">
        <div className="admin-storage-section-heading">
          <AdminPageIcon name="chart" size={34} />
          <h2>Recorded by provider and file type</h2>
        </div>
        {records.length === 0 ? (
          <p className="admin-storage-empty">No media records yet.</p>
        ) : (
          <div className="admin-storage-table-wrap">
            <table className="admin-storage-table">
              <thead>
                <tr>
                  <th scope="col">Provider</th>
                  <th scope="col">File type</th>
                  <th scope="col">Records</th>
                  <th scope="col">Recorded size</th>
                </tr>
              </thead>
              <tbody>
                {records.map((row) => (
                  <tr key={`${row.storageProvider}-${row.mimeType}`}>
                    <td>{row.storageProvider}</td>
                    <td>{row.mimeType || "Unknown"}</td>
                    <td>{row._count._all}</td>
                    <td>
                      {row._sum.sizeBytes == null
                        ? "Unavailable"
                        : `${(row._sum.sizeBytes / 1024 / 1024).toFixed(2)} MB`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
