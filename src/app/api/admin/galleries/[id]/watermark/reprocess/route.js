import { getCurrentAdmin } from "@/features/admin/server/auth";
import { requireGalleryManagement } from "@/features/admin/server/gallery-authorization.mjs";
import { ensureMediaDerivatives } from "@/features/admin/server/media-derivatives.mjs";
import { prisma } from "@/features/admin/server/prisma";
import { isSameSiteOrigin } from "@/lib/url/is-same-origin";

export const runtime = "nodejs";

export async function POST(request, { params }) {
  const admin = await getCurrentAdmin();
  if (!admin) return Response.json({ error: "Unauthorized." }, { status: 401 });
  if (!isSameSiteOrigin(request.headers.get("origin")))
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  const { id } = await params;
  const access = await requireGalleryManagement(prisma, admin, id);
  if (access.error) return Response.json({ error: access.error }, { status: access.status });
  const body = await request.json().catch(() => ({}));
  const cursor =
    typeof body.cursor === "string" && body.cursor.length <= 64
      ? body.cursor
      : null;
  const media = await prisma.galleryMedia.findMany({
    where: {
      galleryId: id,
      storageStatus: "READY",
      trash: null,
      ...(cursor ? { id: { gt: cursor } } : {}),
    },
    orderBy: { id: "asc" },
    take: 10,
  });
  const failures = [];
  for (const item of media) {
    try {
      await ensureMediaDerivatives({ prisma, media: item });
    } catch (error) {
      failures.push(item.id);
      console.error(
        "Derivative retry failed.",
        error?.code || error?.name || "unknown",
      );
    }
  }
  await prisma.adminAuditEvent.create({
    data: {
      adminId: admin.id,
      action: "gallery.derivatives.reprocess",
      targetId: id,
      metadata: { count: media.length, failed: failures.length },
    },
  });
  return Response.json({
    processed: media.length,
    failures,
    nextCursor: media.length === 10 ? media.at(-1).id : null,
  });
}
