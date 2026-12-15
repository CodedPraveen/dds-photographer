export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

const MIME = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

export function detectImageType(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes.length >= 8 && Buffer.from(bytes).subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  if (bytes.length >= 12 && Buffer.from(bytes).toString("ascii", 0, 4) === "RIFF" && Buffer.from(bytes).toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

export function validateUpload(bytes, metadata) {
  if (!bytes?.length || bytes.length > MAX_UPLOAD_BYTES) throw new Error("Choose a JPG, PNG or WebP image up to 15 MB.");
  const type = detectImageType(bytes);
  if (!type || metadata?.format !== type) throw new Error("The file is not a valid JPG, PNG or WebP image.");
  if (!metadata.width || !metadata.height || Math.max(metadata.width, metadata.height) > 8000) throw new Error("Image long edge must be at most 8000 px.");
  return MIME[type];
}

export function validSlot(section, slotKey) {
  if (section === "HERO") return /^hero-(?:[1-9]|1[0-5])$/.test(slotKey);
  if (section === "ABOUT") return slotKey === "about-portrait";
  if (section === "PORTFOLIO") return /^portfolio-(?:[1-9]|1[0-9]|20)$/.test(slotKey);
  if (section === "SERVICE") return /^service-(?:wedding|portrait|event|commercial)$/.test(slotKey);
  return false;
}

export function canServeStorefrontImage(image, id, version) {
  return Boolean(image && image.id === id && image.isActive && image.mimeType === "image/webp" &&
    image.storageKey?.startsWith(`storefront/${id}/`) &&
    version === String(new Date(image.updatedAt).getTime()));
}

export function smallKey(key) {
  return key.replace(/\.webp$/, "-small.webp");
}
