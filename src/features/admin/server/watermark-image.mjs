import sharp from "sharp";

export async function applyWatermark(imageBytes, watermarkBytes, options = {}) {
  const image = sharp(imageBytes, { failOn: "error" });
  const { width, height } = await image.metadata();
  if (!width || !height) throw new Error("Invalid derivative dimensions.");
  const padding = Math.max(12, Math.round(Math.min(width, height) * 0.035));
  const scale = Math.min(60, Math.max(8, Number(options.scale) || 24));
  const shortEdge = Math.min(width, height);
  const orientationFactor = width > height ? 0.82 : 1;
  const requestedWidth = width * (scale / 100) * orientationFactor;
  const maxWidth = Math.max(1, Math.round(Math.min(requestedWidth, shortEdge * 0.42)));
  const maxHeight = Math.max(1, Math.round(height * 0.13));
  const overlay = await sharp(watermarkBytes, { failOn: "error" })
    .resize({
      width: maxWidth,
      height: maxHeight,
      fit: "inside",
      withoutEnlargement: true,
    })
    .png()
    .toBuffer({ resolveWithObject: true });
  const position = options.position || "top-right";
  const horizontal = position.endsWith("left") ? padding : position.endsWith("right") ? width - padding - overlay.info.width : Math.round((width - overlay.info.width) / 2);
  const vertical = position.startsWith("top") ? padding : position.startsWith("bottom") ? height - padding - overlay.info.height : Math.round((height - overlay.info.height) / 2);
  return sharp(imageBytes)
    .composite([{ input: overlay.data, top: vertical, left: horizontal }])
    .webp()
    .toBuffer();
}
