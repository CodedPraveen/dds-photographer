import sharp from "sharp";

const DEFAULT_PRESETS = {
  "16:9": { position: "bottom-right", scale: 18 },
  "4:3": { position: "bottom-right", scale: 20 },
  "1:1": { position: "bottom-right", scale: 22 },
  "4:5": { position: "bottom-center", scale: 18 },
  "3:4": { position: "bottom-center", scale: 16 },
  "9:16": { position: "bottom-center", scale: 12 },
};

export async function applyWatermark(imageBytes, watermarkBytes, options = {}) {
  const image = sharp(imageBytes, { failOn: "error" });
  const { width, height } = await image.metadata();
  if (!width || !height) throw new Error("Invalid derivative dimensions.");
  const padding = Math.max(12, Math.round(Math.min(width, height) * 0.035));
  const ratio = width / height;
  const ratioKey = ratio >= 1.7 ? "16:9" : ratio >= 1.25 ? "4:3" : ratio >= 0.9 ? "1:1" : ratio >= 0.72 ? "4:5" : ratio >= 0.58 ? "3:4" : "9:16";
  const preset = options.presets ? { ...DEFAULT_PRESETS[ratioKey], ...(options.presets[ratioKey] || {}) } : {};
  const scale = Math.min(60, Math.max(8, Number(preset.scale || options.scale) || 24));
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
  const position = preset.position || options.position || "top-right";
  const horizontal = position.endsWith("left") ? padding : position.endsWith("right") ? width - padding - overlay.info.width : Math.round((width - overlay.info.width) / 2);
  const vertical = position.startsWith("top") ? padding : position.startsWith("bottom") ? height - padding - overlay.info.height : Math.round((height - overlay.info.height) / 2);
  return sharp(imageBytes)
    .composite([{ input: overlay.data, top: vertical, left: horizontal }])
    .webp()
    .toBuffer();
}
