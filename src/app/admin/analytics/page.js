import { redirect } from "next/navigation";

import { requireAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";

export default async function AnalyticsPage() {
  const admin = await requireAdmin();
  if (admin.role !== "MASTER_ADMIN") redirect("/admin");
  const [galleries, photos, registrations] = await Promise.all([
    prisma.gallery.count(),
    prisma.galleryMedia.count(),
    prisma.galleryVisitor.count(),
  ]);
  const metrics = [
    { label: "Galleries", value: galleries, detail: "All gallery records created to date" },
    { label: "Photos", value: photos, detail: "All gallery media records created to date, including pending and deleting records" },
    { label: "Visitor registrations", value: registrations, detail: "All recorded gallery registrations created to date. Repeat visits are not counted" },
  ];
  return <main className="admin-page"><header className="admin-page-header"><div><h1>Analytics</h1><p>Lifetime totals from available records, through now.</p></div></header><section className="admin-metric-grid">{metrics.map((metric) => <article className="admin-card gallery-stat-card" key={metric.label}><span>{metric.label}</span><strong>{metric.value}</strong><p>{metric.detail}</p></article>)}</section></main>;
}
