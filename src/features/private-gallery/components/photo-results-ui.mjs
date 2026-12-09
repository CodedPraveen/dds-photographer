export function getAdjacentMatchIndex(index, count, direction) {
  if (!Number.isInteger(index) || !Number.isInteger(count) || count < 1) return null;
  const next = index + direction;
  return next >= 0 && next < count ? next : null;
}

export function getDownloadFilename(index, contentType = "image/jpeg") {
  const extension = {
    "image/png": "png",
    "image/webp": "webp",
    "image/avif": "avif",
    "image/gif": "gif",
  }[contentType.toLowerCase()] || "jpg";
  return `gallery-photo-${String(index + 1).padStart(2, "0")}.${extension}`;
}
