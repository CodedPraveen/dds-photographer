function mediaState(item) {
  return [
    item.id,
    item.altText || "",
    item.mimeType || "",
    item.sizeBytes || 0,
    item.isCover ? "cover" : "gallery",
    item.storageStatus || "",
    item.trash?.status || "",
  ].join("|");
}

function sameMediaState(first, second) {
  return (
    first.length === second.length &&
    first.every((item, index) => mediaState(item) === mediaState(second[index]))
  );
}

/**
 * Merge the server snapshot into the media currently rendered by the client.
 *
 * A refresh can briefly deliver an empty or stale RSC snapshot while an upload
 * is completing. Keep valid client rows until the server has a useful snapshot,
 * and preserve locally-added rows that are not in that snapshot yet.
 */
export function mergeGalleryMedia(current, incoming) {
  const currentItems = Array.isArray(current) ? current : [];
  const incomingItems = Array.isArray(incoming) ? incoming : [];

  if (incomingItems.length === 0 && currentItems.length > 0) {
    return currentItems;
  }

  const currentById = new Map(currentItems.map((item) => [item.id, item]));
  const incomingIds = new Set(incomingItems.map((item) => item.id));
  const merged = incomingItems.map((item) => ({
    ...currentById.get(item.id),
    ...item,
  }));

  for (const item of currentItems) {
    if (!incomingIds.has(item.id)) merged.push(item);
  }

  return sameMediaState(currentItems, merged) ? currentItems : merged;
}

export function upsertGalleryMediaItem(current, item) {
  if (!item?.id) return current;

  const currentItems = Array.isArray(current) ? current : [];
  const index = currentItems.findIndex((candidate) => candidate.id === item.id);
  const normalized = {
    storageStatus: "READY",
    trash: null,
    ...item,
  };

  if (index < 0) return [...currentItems, normalized];

  const next = currentItems.slice();
  next[index] = { ...currentItems[index], ...normalized };
  return sameMediaState(currentItems, next) ? currentItems : next;
}
