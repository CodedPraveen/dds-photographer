import sharp from "sharp";

export async function applyWatermark(imageBytes, watermarkBytes) {
  const image = sharp(imageBytes, { failOn: "error" });
  const { width, height } = await image.metadata();
  if (!width || !height) throw new Error("Invalid derivative dimensions.");
  const padding = Math.max(12, Math.round(Math.min(width, height) * 0.035));
  const maxWidth = Math.max(1, Math.round(width * 0.24));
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
  return sharp(imageBytes)
    .composite([
      {
        input: overlay.data,
        top: padding,
        left: width - padding - overlay.info.width,
      },
    ])
    .webp()
    .toBuffer();
}
