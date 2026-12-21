import Image from "next/image";
import Link from "next/link";

import { AdminPageIcon } from "@/features/admin/components/AdminPageIcon";
import { AdminPageNav } from "@/features/admin/components/AdminPageNav";
import { requireAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";

const PAGE_SIZE = 24;

export default async function MediaPage({ searchParams }) {
  await requireAdmin();
  const params = await searchParams;
  const search = typeof params?.search === "string" ? params.search.trim().slice(0, 160) : "";
  const status = ["READY", "PENDING", "DELETING"].includes(params?.status) ? params.status : "";
  const page = Math.max(1, Math.min(10000, Number.parseInt(params?.page, 10) || 1));
  const where = {
    ...(search && { gallery: { title: { contains: search, mode: "insensitive" } } }),
    ...(status && { storageStatus: status }),
  };
  const media = await prisma.galleryMedia.findMany({
    where,
    select: { id: true, galleryId: true, altText: true, mimeType: true, sizeBytes: true, width: true, height: true, createdAt: true, storageStatus: true, gallery: { select: { title: true } }, trash: { select: { id: true } } },
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
  });

  const groups = media.slice(0, PAGE_SIZE).reduce((result, item) => {
    const group = result.get(item.galleryId) || { title: item.gallery.title, items: [] };
    group.items.push(item);
    result.set(item.galleryId, group);
    return result;
  }, new Map());

  return (
    <main className="admin-page">
      <header className="admin-media-hero"><div className="admin-media-hero-icon"><AdminPageIcon name="document" size={42} /></div><div><h1>Photos &amp; Media</h1><p>Browse and manage photos, grouped by gallery.</p></div></header>
      <form className="gallery-list-toolbar" action="/admin/media">
        <input className="admin-input gallery-search" type="search" name="search" aria-label="Search gallery" placeholder="Search gallery…" defaultValue={search} />
        <select className="admin-input gallery-filter" name="status" aria-label="Media status" defaultValue={status}><option value="">All statuses</option><option value="READY">Ready</option><option value="PENDING">Pending</option><option value="DELETING">Deleting</option></select>
        <button className="admin-secondary-button" type="submit">Filter</button><Link className="admin-secondary-button admin-media-watermark" href="/admin/settings">Watermark settings</Link>
      </form>
      {groups.size === 0 ? <div className="admin-card"><p>No media records match these filters.</p></div> : [...groups.entries()].map(([galleryId, group]) => (
        <section className="admin-card" key={galleryId}>
          <div className="admin-section-heading"><div><h2>{group.title}</h2><p>{group.items.length} photo{group.items.length === 1 ? "" : "s"}</p></div><Link href={`/admin/galleries/${galleryId}`}>Open gallery</Link></div>
          <div className="admin-media-grid">{group.items.map((item) => (
            <article className="admin-media-item" key={item.id}>
              {item.storageStatus === "READY" && !item.trash ? <Image className="admin-media-preview" src={`/api/admin/galleries/${encodeURIComponent(item.galleryId)}/media/${encodeURIComponent(item.id)}`} alt={item.altText || "Gallery photo"} width={320} height={240} unoptimized /> : <div className="admin-media-preview admin-media-unavailable">Preview unavailable</div>}
              <div className="admin-media-item-copy"><h3>{item.altText || "Untitled photo"}</h3><p>{item.storageStatus} · {item.mimeType || "Type unknown"}</p><p>{item.width && item.height ? `${item.width} × ${item.height} · ` : ""}{item.sizeBytes == null ? "Size unknown" : `${(item.sizeBytes / 1024 / 1024).toFixed(2)} MB`}</p></div>
            </article>
          ))}</div>
        </section>
      ))}
      <AdminPageNav page={page} hasNext={media.length > PAGE_SIZE} query={{ search, status }} />
    </main>
  );
}
