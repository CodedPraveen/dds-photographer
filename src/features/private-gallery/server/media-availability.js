export function isGalleryMediaDeliverable(media) {
  if (!media || media.trash) return false;

  // Legacy development objects may not have a storage status yet, but a
  // known unavailable status must always win over the development-key path.
  if (media.storageStatus && media.storageStatus !== "READY") return false;

  return (
    media.storageStatus === "READY" ||
    media.storageKey?.startsWith("development/")
  );
}
