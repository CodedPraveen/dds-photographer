import { getCurrentAdmin } from "@/features/admin/server/auth";
import { requireGalleryManagement } from "@/features/admin/server/gallery-authorization.mjs";
import { renderGalleryPoster } from "@/features/admin/server/gallery-poster.mjs";
import { readMediaVariant } from "@/features/admin/server/media-derivatives.mjs";
import { prisma } from "@/features/admin/server/prisma";
import {
  buildGalleryUrl,
  getGalleryLinkToken,
} from "@/features/private-gallery/server/gallery-access";
import { downloadFile } from "@/lib/storage";

export const runtime = "nodejs";

async function asBuffer(body) {
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Blob) return Buffer.from(await body.arrayBuffer());
  const chunks = [];
  for await (const chunk of body) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

export async function GET(_request, { params }) {
  const admin = await getCurrentAdmin();
  if (!admin)
    return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  const access = await requireGalleryManagement(prisma, admin, id);
  if (access.error) return new Response(access.error, { status: access.status });
  const gallery = await prisma.gallery.findUnique({
    where: { id },
    include: {
      media: {
        where: { storageStatus: "READY", trash: null, isCover: true },
        take: 1,
        include: {
          versions: {
            where: { isActive: true },
            include: { derivatives: true },
          },
        },
      },
    },
  });
  if (!gallery) return new Response("Not found", { status: 404 });
  if (!gallery.isActive || !gallery.media.length)
    return new Response("An active gallery with a cover photo is required.", {
      status: 409,
    });
  try {
    const settings = await prisma.studioSettings.findUnique({
      where: { id: 1 },
    });
    const cover = gallery.media[0];
    const selected = await readMediaVariant({
      prisma,
      media: cover,
      variant: "medium",
    });
    if (!selected?.storageKey)
      return new Response("Cover preview unavailable.", { status: 503 });
    const coverBytes = await asBuffer(
      await downloadFile(selected.storageKey, selected.storageProvider),
    );
    const logoBytes = settings?.logoObjectKey
      ? await asBuffer(
          await downloadFile(
            settings.logoObjectKey,
            settings.logoStorageProvider,
          ),
        )
      : null;
    const galleryUrl = buildGalleryUrl(await getGalleryLinkToken(gallery));
    const image = await renderGalleryPoster({
      title: gallery.title,
      galleryUrl,
      brandName: settings?.displayName || "DDS Photographer",
      contactText: settings?.contactText,
      coverBytes,
      logoBytes,
    });
    return new Response(image, {
      headers: {
        "Content-Type": "image/png",
        "Content-Disposition":
          'attachment; filename="gallery-share-poster.png"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error(
      "Gallery poster failed.",
      error?.code || error?.name || "unknown",
    );
    return new Response("Poster unavailable. Try again.", {
      status: 503,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
}
