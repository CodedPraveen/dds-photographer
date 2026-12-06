export function isGalleryMediaDeliverable(media) {
  return Boolean(
    media && !media.trash && media.storageStatus === "READY",
  );
}
