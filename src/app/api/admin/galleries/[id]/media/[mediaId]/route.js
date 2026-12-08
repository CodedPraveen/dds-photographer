import { NextResponse } from "next/server";

import { getCurrentAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";
import { isGalleryMediaDeliverable } from "@/features/private-gallery/server/media-availability";
import { deleteFile, downloadFile } from "@/lib/storage";
import { isSameSiteOrigin } from "@/lib/url/is-same-origin";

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
const MAX_RESPONSE_SIZE = 15 * 1024 * 1024;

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
      storageStatus: true,
      mimeType: true,
      sizeBytes: true,
      trash: { select: { id: true } },
    },
  });

  if (
    !media ||
    !isGalleryMediaDeliverable(media) ||
    media.sizeBytes > MAX_RESPONSE_SIZE ||
    !ALLOWED_IMAGE_TYPES.has(media.mimeType?.toLowerCase())
  ) {
    return new Response("Not found", { status: 404, headers: PRIVATE_HEADERS });
  }

  try {
    const body = await downloadFile(media.storageKey, media.storageProvider);
    if (Buffer.isBuffer(body) && body.length > MAX_RESPONSE_SIZE) {
      return new Response("Media unavailable", {
        status: 503,
        headers: PRIVATE_HEADERS,
      });
    }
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

  if (!isSameSiteOrigin(request.headers.get("origin"))) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  }

  const { id: galleryId, mediaId } = await params;
  try {
    const { deleteGalleryMedia } =
      await import("@/features/admin/server/delete-gallery-media");
    const result = await deleteGalleryMedia({
      prisma,
      adminId: admin.id,
      galleryId,
      mediaId,
      deleteObject: deleteFile,
    });
    if (result.status === "not-found") {
      return NextResponse.json({ error: "Photo not found." }, { status: 404 });
    }
    if (result.status === "busy") {
      return NextResponse.json(
        { error: "Photo deletion is already being processed. Retry shortly." },
        { status: 409, headers: { "Retry-After": "2" } },
      );
    }
    if (result.status === "failed") {
      return NextResponse.json(
        { error: "Photo cleanup is pending. Retry deletion safely.", faceSearchSync: result.faceSearchSync || "unknown" },
        { status: 503, headers: { "Retry-After": "2" } },
      );
    }
    return NextResponse.json({ success: true, idempotent: result.idempotent, faceSearchSync: result.faceSearchSync || "disabled" });
  } catch (error) {
    console.error(
      "Gallery media deletion failed.",
      error?.code || error?.name || "unknown",
    );
    return NextResponse.json(
      { error: "Photo deletion is pending. Retry safely." },
      { status: 503, headers: { "Retry-After": "2" } },
    );
  }
}
