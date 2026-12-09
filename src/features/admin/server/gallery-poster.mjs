import QRCode from "qrcode";
import sharp from "sharp";

function escapeXml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[character],
  );
}

function titleLines(title) {
  const words = String(title).trim().split(/\s+/);
  const lines = [""];
  for (const word of words) {
    const current = lines.at(-1);
    if (current && `${current} ${word}`.length > 29 && lines.length < 3)
      lines.push(word);
    else lines[lines.length - 1] = current ? `${current} ${word}` : word;
  }
  return lines
    .map(
      (line, index) =>
        `<text x="540" y="${235 + index * 62}" text-anchor="middle" fill="#f9f4e9" font-size="52" font-weight="600">${escapeXml(line)}</text>`,
    )
    .join("");
}

export async function renderGalleryPoster({
  title,
  galleryUrl,
  brandName,
  contactText,
  coverBytes,
  logoBytes,
}) {
  if (!coverBytes)
    throw new Error("A cover photo is required for a gallery poster.");
  const qr = await QRCode.toBuffer(galleryUrl, {
    type: "png",
    width: 260,
    margin: 2,
    errorCorrectionLevel: "M",
  });
  const cover = await sharp(coverBytes)
    .rotate()
    .resize(904, 650, { fit: "cover" })
    .png()
    .toBuffer();
  const logo = logoBytes
    ? await sharp(logoBytes).resize(125, 90, { fit: "inside" }).png().toBuffer()
    : null;
  const background = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1600"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#182322"/><stop offset="1" stop-color="#45514a"/></linearGradient></defs><rect width="1080" height="1600" fill="url(#g)"/><rect x="27" y="27" width="1026" height="1546" rx="30" fill="none" stroke="#c6a875" stroke-width="3"/><rect x="43" y="43" width="994" height="1514" rx="22" fill="none" stroke="#c6a875" stroke-opacity=".5"/><text x="540" y="115" text-anchor="middle" fill="#d4bd91" font-family="Arial,sans-serif" font-size="29" letter-spacing="6">${escapeXml(brandName || "PHOTOGRAPHY")}</text>${titleLines(title)}<rect x="80" y="402" width="920" height="666" rx="14" fill="#d4bd91"/><rect x="75" y="1100" width="930" height="420" rx="18" fill="#f5f1e8"/><text x="540" y="1170" text-anchor="middle" fill="#26342e" font-family="Arial,sans-serif" font-size="34" font-weight="600">SCAN TO VIEW PHOTOS</text><text x="540" y="1490" text-anchor="middle" fill="#26342e" font-family="Arial,sans-serif" font-size="23">${escapeXml(contactText || brandName || "")}</text></svg>`;
  const composites = [
    { input: cover, left: 88, top: 410 },
    { input: qr, left: 410, top: 1200 },
  ];
  if (logo) composites.push({ input: logo, left: 90, top: 65 });
  return sharp(Buffer.from(background)).composite(composites).png().toBuffer();
}
