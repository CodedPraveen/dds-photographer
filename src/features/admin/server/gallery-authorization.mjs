import "server-only";

export function canManageGallery(admin, gallery) {
  return admin?.role === "MASTER_ADMIN" || (admin?.role === "ADMIN" && gallery?.createdByAdminId === admin.id);
}

export function assertCanManageGallery(admin, gallery) {
  if (!canManageGallery(admin, gallery)) throw new Error("You may only manage galleries you created.");
}
