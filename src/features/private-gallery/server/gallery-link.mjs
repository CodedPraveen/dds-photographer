export function buildGalleryUrl(token, siteUrl = process.env.NEXT_PUBLIC_SITE_URL) {
  const origin = siteUrl || "http://localhost:3000";
  return `${origin}/gallery/${encodeURIComponent(token)}`;
}
