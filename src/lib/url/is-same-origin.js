function parseOrigin(value) {
  if (typeof value !== "string" || !value.trim()) return null;

  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    if (url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function isSameSiteOrigin(origin) {
  const configuredOrigin = parseOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  const requestOrigin = parseOrigin(origin);

  return Boolean(
    configuredOrigin && requestOrigin && configuredOrigin === requestOrigin,
  );
}
