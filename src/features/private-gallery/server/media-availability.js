export function isGalleryMediaDeliverable(media) {
  if (media?.storageKey?.startsWith("development/")) return true;
  return media?.storageStatus === "READY" && !media.trash;
}
