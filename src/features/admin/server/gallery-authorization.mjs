import "server-only";

export function canManageGallery(admin, gallery) {
  return admin?.role === "MASTER_ADMIN" || (admin?.role === "ADMIN" && gallery?.createdByAdminId === admin.id);
}

export function assertCanManageGallery(admin, gallery) {
  if (!canManageGallery(admin, gallery)) throw new Error("You may only manage galleries you created.");
}

export async function requireGalleryManagement(prisma, admin, galleryId) {
  const gallery = await prisma.gallery.findUnique({ where: { id: galleryId }, select: { id: true, createdByAdminId: true } });
  if (!gallery) return { error: "Gallery not found.", status: 404 };
  if (!canManageGallery(admin, gallery)) return { error: "You may only manage galleries you created.", status: 403 };
  return { gallery };
}
