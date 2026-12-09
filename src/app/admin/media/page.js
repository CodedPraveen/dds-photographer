import Image from "next/image";
import Link from "next/link";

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

  return (
    <main className="admin-page">
      <header className="admin-page-header"><div><h1>Photos &amp; Media</h1><p>Recorded photos across your galleries.</p></div></header>
      <form className="gallery-list-toolbar" action="/admin/media">
        <input className="admin-input gallery-search" type="search" name="search" aria-label="Search gallery" placeholder="Search gallery" defaultValue={search} />
        <select className="admin-input gallery-filter" name="status" aria-label="Media status" defaultValue={status}><option value="">All statuses</option><option value="READY">Ready</option><option value="PENDING">Pending</option><option value="DELETING">Deleting</option></select>
        <button className="admin-secondary-button" type="submit">Filter</button>
      </form>
      {media.length === 0 ? <div className="admin-card"><p>No media records match these filters.</p></div> : <div className="admin-media-grid">{media.slice(0, PAGE_SIZE).map((item) => (
        <article className="admin-card" key={item.id}>
          {item.storageStatus === "READY" && !item.trash ? <Image className="admin-media-preview" src={`/api/admin/galleries/${encodeURIComponent(item.galleryId)}/media/${encodeURIComponent(item.id)}`} alt={item.altText || "Gallery photo"} width={320} height={240} unoptimized /> : <div className="admin-media-preview admin-media-unavailable">Preview unavailable</div>}
          <h2>{item.altText || "Untitled photo"}</h2><p><Link href={`/admin/galleries/${item.galleryId}`}>{item.gallery.title}</Link></p>
          <p>{item.storageStatus} · {item.mimeType || "Type unknown"} · {item.sizeBytes == null ? "Size unknown" : `${(item.sizeBytes / 1024 / 1024).toFixed(2)} MB`}</p>
          <p>{item.width && item.height ? `${item.width} × ${item.height} · ` : ""}Uploaded {item.createdAt.toLocaleDateString("en-IN")}</p>
        </article>
      ))}</div>}
      <AdminPageNav page={page} hasNext={media.length > PAGE_SIZE} query={{ search, status }} />
    </main>
  );
}
