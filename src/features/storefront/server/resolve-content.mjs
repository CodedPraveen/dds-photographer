const serviceSlots = [
  "service-wedding",
  "service-portrait",
  "service-event",
  "service-commercial",
];

function url(image, small = false) {
  return `/storefront-media/${image.id}?v=${new Date(image.updatedAt).getTime()}${small ? "&size=small" : ""}`;
}

export function resolveStorefrontContent(content, records = []) {
  const bySlot = new Map(records.filter((image) => image.isActive).map((image) => [`${image.section}:${image.slotKey}`, image]));
  const portfolio = content.portfolio.map((item, index) => {
    const image = bySlot.get(`PORTFOLIO:portfolio-${index + 1}`);
    return image ? { ...item, mediaUrl: url(image, true), largeMediaUrl: url(image), altText: image.altText, sortOrder: image.sortOrder } : item;
  });
  const heroImages = records.filter((image) => image.section === "HERO" && image.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
  const hero = (heroImages.length ? heroImages : content.portfolio.slice(0, 4)).map((item, index) => {
    const image = heroImages.length ? item : bySlot.get(`PORTFOLIO:portfolio-${index + 1}`);
    return image ? { ...item, mediaUrl: url(image), altText: image.altText } : item;
  });
  const portrait = bySlot.get("ABOUT:about-portrait");
  const about = portrait ? { ...content.about, image: url(portrait), imageAlt: portrait.altText } : content.about;
  const services = content.services.map((item, index) => {
    const image = bySlot.get(`SERVICE:${serviceSlots[index]}`);
    return image ? { ...item, mediaUrl: url(image, true), altText: image.altText } : item;
  });
  return { hero, about, portfolio, services };
}
