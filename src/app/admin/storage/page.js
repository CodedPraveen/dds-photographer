import { requireAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";

export default async function StoragePage() {
  await requireAdmin();
  const records = await prisma.galleryMedia.groupBy({ by: ["storageProvider", "mimeType"], _count: { _all: true }, _sum: { sizeBytes: true } });
  const recordedFiles = records.reduce((total, row) => total + row._count._all, 0);
  return <main className="admin-page"><header className="admin-page-header"><div><h1>Storage</h1><p>Metadata recorded for gallery media.</p></div></header><section className="admin-card"><h2>Recorded files</h2><p>{recordedFiles} media records</p><p>Provider health and actual stored bytes are unavailable. Sizes below reflect recorded metadata only. Records without size metadata are excluded from byte totals.</p></section><section className="admin-card admin-table-wrap"><h2>Recorded by provider and file type</h2>{records.length === 0 ? <p>No media records yet.</p> : <table className="admin-data-table"><thead><tr><th scope="col">Provider</th><th scope="col">File type</th><th scope="col">Records</th><th scope="col">Recorded size</th></tr></thead><tbody>{records.map((row) => <tr key={`${row.storageProvider}-${row.mimeType}`}><td>{row.storageProvider}</td><td>{row.mimeType || "Unknown"}</td><td>{row._count._all}</td><td>{row._sum.sizeBytes == null ? "Unavailable" : `${(row._sum.sizeBytes / 1024 / 1024).toFixed(2)} MB`}</td></tr>)}</tbody></table>}</section></main>;
}
