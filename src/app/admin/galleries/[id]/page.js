import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";

import GalleryMediaManager from "@/features/admin/components/GalleryMediaManager";
import GalleryQrCode from "@/features/admin/components/GalleryQrCode";
import {
  deleteGallery,
  revokeGallery,
  updateGallery,
} from "@/features/admin/server/actions";
import { requireAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";
import {
  buildGalleryUrl,
  getGalleryLinkToken,
} from "@/features/private-gallery/server/gallery-access";

export default async function GalleryAdminPage({ params, searchParams }) {
  await requireAdmin();

  const { id } = await params;
  const query = await searchParams;

  const gallery = await prisma.gallery.findUnique({
    where: { id },
    include: {
      media: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          altText: true,
          mimeType: true,
          sizeBytes: true,
          isCover: true,
          storageStatus: true,
          trash: { select: { status: true } },
        },
      },
      _count: {
        select: {
          media: { where: { storageStatus: "READY", trash: null } },
          visitors: true,
        },
      },
    },
  });

  if (!gallery) notFound();

  const token = gallery.isActive ? await getGalleryLinkToken(gallery) : null;

  const galleryUrl = token ? buildGalleryUrl(token) : null;
  const qrDataUrl = galleryUrl
    ? await QRCode.toDataURL(galleryUrl, {
        errorCorrectionLevel: "M",
        margin: 2,
        width: 320,
      })
    : null;

  return (
    <main className="admin-page">
      <div className="admin-page-header">
        <div>
          <Link href="/admin/galleries" className="admin-back-link">
            ← All galleries
          </Link>

          <h1>{gallery.title}</h1>
          <p>Manage gallery details and private access.</p>
        </div>

        <span
          className={`admin-status ${
            gallery.isActive ? "is-active" : "is-inactive"
          }`}
        >
          {gallery.isActive ? "Active" : "Inactive"}
        </span>
      </div>

      {query?.delete === "retry" && (
        <p className="gallery-warning-message" role="alert">
          Gallery access is disabled. Some image cleanup is still pending. Retry
          deleting this gallery after checking local PostgreSQL availability.
        </p>
      )}

      <div className="gallery-stats-grid">
        <div className="admin-card gallery-stat-card">
          <span>Photos</span>
          <strong>{gallery._count.media}</strong>
        </div>

        <div className="admin-card gallery-stat-card">
          <span>Visitors</span>
          <strong>{gallery._count.visitors}</strong>
        </div>

        <div className="admin-card gallery-stat-card">
          <span>Token version</span>
          <strong>{gallery.tokenVersion}</strong>
        </div>
      </div>

      <section className="admin-card gallery-detail-card">
        <div className="admin-section-heading">
          <div>
            <h2>Gallery settings</h2>
            <p>Update the title, banner image, and access status.</p>
          </div>
        </div>

        <form
          action={updateGallery.bind(null, id)}
          className="gallery-edit-form"
        >
          <label className="gallery-field">
            <span>Gallery title</span>
            <input
              className="admin-input"
              name="title"
              defaultValue={gallery.title}
              maxLength={160}
              required
            />
          </label>

          <fieldset className="gallery-field">
            <legend>Gallery banner</legend>
            <p className="admin-help-text">
              Choose the image visitors see first on the shared gallery link and
              QR poster.
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {gallery.media
                .filter((item) => item.storageStatus === "READY" && !item.trash)
                .map((item) => (
                  <label
                    className="cursor-pointer rounded-lg border border-gray-200 p-2 has-[:checked]:border-violet-600 has-[:checked]:ring-2 has-[:checked]:ring-violet-200"
                    key={item.id}
                  >
                    <input
                      className="sr-only"
                      type="radio"
                      name="bannerMediaId"
                      value={item.id}
                      defaultChecked={item.isCover}
                    />
                    <Image
                      alt={item.altText || "Gallery banner option"}
                      className="aspect-[4/3] w-full rounded object-cover"
                      src={`/api/admin/galleries/${id}/media/${item.id}?variant=thumbnail`}
                      width={240}
                      height={180}
                      unoptimized
                    />
                    <span className="mt-2 block truncate text-xs font-semibold text-gray-700">
                      {item.altText || "Gallery photo"}
                    </span>
                  </label>
                ))}
            </div>
          </fieldset>

          <label className="gallery-field">
            <span>Guest access mode</span>
            <select
              className="admin-input"
              name="accessMode"
              defaultValue={gallery.accessMode}
            >
              <option value="FULL_ACCESS">Full gallery</option>
              <option value="FACE_SEARCH">Face search matches only</option>
              <option value="PHOTO_SELECTION">
                Full gallery with photo selection
              </option>
              <option value="VIP_FACE_SEARCH">
                VIP face search matches only
              </option>
            </select>
          </label>

          <label className="gallery-checkbox-field">
            <input
              name="isActive"
              type="checkbox"
              defaultChecked={gallery.isActive}
            />
            <span>Allow visitors to access this gallery</span>
          </label>

          <div className="gallery-detail-meta">
            <span>Created: {gallery.createdAt.toLocaleString("en-IN")}</span>
            <span>
              Last updated: {gallery.updatedAt.toLocaleString("en-IN")}
            </span>
          </div>

          <button className="admin-primary-button" type="submit">
            Save changes
          </button>
        </form>
      </section>

      <section className="admin-card gallery-detail-card">
        <div className="admin-section-heading">
          <div>
            <h2>Private Gallery Links</h2>
            <p>
              Share this link with clients to give them access to the gallery.
            </p>
          </div>
        </div>

        {galleryUrl ? (
          <GalleryQrCode
            galleryUrl={galleryUrl}
            qrDataUrl={qrDataUrl}
            posterUrl={`/api/admin/galleries/${id}/poster`}
          />
        ) : (
          <div className="gallery-warning-message">
            This gallery is inactive. Its private link is currently unavailable.
          </div>
        )}

        <p className="admin-help-text">
          This QR code contains the same signed 30-day link shown above. A new
          token is generated when this admin page renders; revoking the gallery
          increments its token version and invalidates previously issued links.
        </p>

        <form action={revokeGallery.bind(null, id)}>
          <button
            className="admin-secondary-button"
            type="submit"
            disabled={!gallery.isActive}
          >
            Revoke gallery access
          </button>
        </form>
      </section>

      <GalleryMediaManager galleryId={gallery.id} media={gallery.media} />

      <section className="admin-card gallery-danger-card">
        <div>
          <h2>Delete gallery</h2>
          <p>
            Permanently delete this gallery and its related database records.
            This action cannot be undone.
          </p>
        </div>

        <form action={deleteGallery.bind(null, id)}>
          <button className="admin-danger-button" type="submit">
            Delete gallery
          </button>
        </form>
      </section>
    </main>
  );
}
