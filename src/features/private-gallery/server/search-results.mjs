export function selectCurrentGalleryMatches({ galleryId, matches, media }) {
  if (typeof galleryId !== "string" || !galleryId || !Array.isArray(matches) || !Array.isArray(media)) {
    throw new TypeError("Gallery, matches, and media are required.");
  }
  const eligible = new Map(media.filter((item) =>
    item.galleryId === galleryId && item.storageStatus === "READY" && !item.trash &&
    item.lifecycle?.galleryId === galleryId && !item.lifecycle.deleted,
  ).map((item) => [item.id, item]));
  const seen = new Set();
  return matches.flatMap((match) => {
    const item = eligible.get(match.mediaId);
    if (!item || seen.has(item.id) || match.galleryId !== galleryId ||
      match.mediaRevision !== item.lifecycle.revision ||
      match.modelId == null || match.modelVersion == null) return [];
    seen.add(item.id);
    return [{ id: item.id, altText: item.altText }];
  });
}
