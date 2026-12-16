import "server-only";

const MAX_GALLERY_ERRORS = 50;

export async function recordGalleryError(
  prisma,
  { galleryId, source, code, route = null, status = null },
) {
  if (!galleryId || !source || !code) return;
  await prisma.$transaction(async (tx) => {
    await tx.galleryErrorLog.create({
      data: { galleryId, source, code, route, status },
    });
    const old = await tx.galleryErrorLog.findMany({
      where: { galleryId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: MAX_GALLERY_ERRORS,
      select: { id: true },
    });
    if (old.length) {
      await tx.galleryErrorLog.deleteMany({
        where: { id: { in: old.map((entry) => entry.id) } },
      });
    }
  });
}
