import { NextResponse } from "next/server";

import { getCurrentAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";
import { deleteFile, downloadFile } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
};

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
]);

export async function GET(_request, { params }) {
  const admin = await getCurrentAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id: galleryId, mediaId } = await params;
  const media = await prisma.galleryMedia.findFirst({
    where: { id: mediaId, galleryId },
    select: {
      storageKey: true,
      storageProvider: true,
      mimeType: true,
    },
  });

  if (!media || !ALLOWED_IMAGE_TYPES.has(media.mimeType?.toLowerCase())) {
    return new Response("Not found", { status: 404, headers: PRIVATE_HEADERS });
  }

  try {
    const body = await downloadFile(media.storageKey, media.storageProvider);
    return new Response(body, {
      headers: {
        ...PRIVATE_HEADERS,
        "Content-Type": media.mimeType.toLowerCase(),
      },
    });
  } catch {
    return new Response("Media unavailable", {
      status: 503,
      headers: PRIVATE_HEADERS,
    });
  }
}

export async function DELETE(request, { params }) {
  const admin = await getCurrentAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  }

  const { id: galleryId, mediaId } = await params;
  const media = await prisma.galleryMedia.findFirst({
    where: { id: mediaId, galleryId },
    select: {
      id: true,
      storageKey: true,
      storageProvider: true,
      isCover: true,
    },
  });

  if (!media) {
    return NextResponse.json({ error: "Photo not found." }, { status: 404 });
  }

  try {
    // Keep the database record if storage deletion fails so the operation can
    // be retried without losing the reference needed to locate the object.
    await deleteFile(media.storageKey, media.storageProvider);
    await prisma.$transaction(async (tx) => {
      await tx.galleryMedia.delete({ where: { id: media.id } });

      if (media.isCover) {
        const nextCover = await tx.galleryMedia.findFirst({
          where: { galleryId },
          orderBy: { sortOrder: "asc" },
          select: { id: true },
        });
        if (nextCover) {
          await tx.galleryMedia.update({
            where: { id: nextCover.id },
            data: { isCover: true },
          });
        }
      }

      await tx.adminAuditEvent.create({
        data: {
          adminId: admin.id,
          action: "gallery.media.delete",
          targetId: media.id,
          metadata: { galleryId },
        },
      });
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Gallery media deletion failed:", error);
    return NextResponse.json(
      { error: "Photo deletion failed. Please retry." },
      { status: 500 },
    );
  }
}
