import Link from "next/link";
import { redirect } from "next/navigation";

import { AdminPageNav } from "@/features/admin/components/AdminPageNav";
import { requireAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";

const PAGE_SIZE = 50;

export default async function VisitorsPage({ searchParams }) {
  const admin = await requireAdmin();
  if (admin.role !== "MASTER_ADMIN") redirect("/admin");
  const params = await searchParams;
  const search = typeof params?.search === "string" ? params.search.trim().slice(0, 160) : "";
  const page = Math.max(1, Math.min(10000, Number.parseInt(params?.page, 10) || 1));
  const visitors = await prisma.galleryVisitor.findMany({
    where: search ? { gallery: { title: { contains: search, mode: "insensitive" } } } : undefined,
    select: { id: true, createdAt: true, gallery: { select: { id: true, title: true } } },
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
  });
  return (
    <main className="admin-page">
      <header className="admin-page-header"><div><h1>Visitors</h1><p>Gallery registrations. Each row represents one recorded registration, not a visit.</p></div></header>
      <form className="gallery-list-toolbar" action="/admin/visitors"><input className="admin-input gallery-search" type="search" name="search" aria-label="Search gallery" placeholder="Search gallery" defaultValue={search} /><button className="admin-secondary-button" type="submit">Search</button></form>
      {visitors.length === 0 ? <div className="admin-card"><p>No registrations match this search.</p></div> : <div className="admin-card admin-table-wrap"><table className="admin-data-table"><thead><tr><th scope="col">Gallery</th><th scope="col">Registered</th></tr></thead><tbody>{visitors.slice(0, PAGE_SIZE).map((visitor) => <tr key={visitor.id}><td><Link href={`/admin/galleries/${visitor.gallery.id}`}>{visitor.gallery.title}</Link></td><td>{visitor.createdAt.toLocaleString("en-IN")}</td></tr>)}</tbody></table></div>}
      <AdminPageNav page={page} hasNext={visitors.length > PAGE_SIZE} query={{ search }} />
    </main>
  );
}
