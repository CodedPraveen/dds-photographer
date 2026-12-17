import { createHash, randomUUID } from "node:crypto";

import sharp from "sharp";

import { getCurrentAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";
import { uploadFile } from "@/lib/storage";
import { getStorageProvider } from "@/lib/storage/storage-config";
import { isSameSiteOrigin } from "@/lib/url/is-same-origin";

export const runtime = "nodejs";

export async function POST(request) {
  const admin = await getCurrentAdmin();
  if (!admin) return Response.json({ error: "Unauthorized." }, { status: 401 });
  if (!isSameSiteOrigin(request.headers.get("origin")))
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  const form = await request.formData();
  const file = form.get("watermark");
  const positions = ["top-left", "top-center", "top-right", "center-left", "center", "center-right", "bottom-left", "bottom-center", "bottom-right"];
  const position = positions.includes(form.get("position")) ? form.get("position") : "top-right";
  const scale = Math.min(60, Math.max(8, Number.parseInt(form.get("scale"), 10) || 24));
  const rawPresets = form.get("presets");
  let presets = null;
  if (typeof rawPresets === "string" && rawPresets.trim()) {
    try { presets = JSON.parse(rawPresets); } catch { presets = null; }
  }
  const previous = await prisma.studioSettings.findUnique({ where: { id: 1 }, select: { currentWatermark: { select: { id: true, presets: true } } } });
  const previousPresets = previous?.currentWatermark?.presets && typeof previous.currentWatermark.presets === "object" ? previous.currentWatermark.presets : {};
  const mergedPresets = presets && typeof presets === "object" ? { ...previousPresets, ...presets } : previousPresets;
  if (!(file instanceof File) || file.size === 0) {
    if (!previous?.currentWatermark) return Response.json({ error: "Choose a PNG or WebP image up to 2 MB." }, { status: 400 });
    try {
      await prisma.$transaction(async (tx) => {
        await tx.watermarkAsset.update({ where: { id: previous.currentWatermark.id }, data: { position, scale, presets: mergedPresets } });
        await tx.adminAuditEvent.create({ data: { adminId: admin.id, action: "studio.watermark.settings.update", targetId: previous.currentWatermark.id } });
      });
      return Response.json({ success: true });
    } catch (error) {
      console.error("Watermark settings update failed.", error?.code || error?.name || "unknown");
      return Response.json({ error: "Watermark settings could not be saved." }, { status: 503 });
    }
  }
  if (file.size > 2 * 1024 * 1024)
    return Response.json(
      { error: "Choose a PNG or WebP image up to 2 MB." },
      { status: 400 },
    );
  const bytes = Buffer.from(await file.arrayBuffer());
  const isPng = bytes
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isWebp =
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP";
  if (!isPng && !isWebp)
    return Response.json(
      { error: "Choose a valid PNG or WebP image." },
      { status: 400 },
    );
  let metadata;
  try {
    metadata = await sharp(bytes, { failOn: "error" }).metadata();
  } catch {
    return Response.json(
      { error: "Image could not be read." },
      { status: 400 },
    );
  }
  if (
    !metadata.width ||
    !metadata.height ||
    metadata.width > 4000 ||
    metadata.height > 4000
  )
    return Response.json(
      { error: "Watermark dimensions must be at most 4000 px." },
      { status: 400 },
    );
  const id = randomUUID();
  const provider = getStorageProvider();
  const mimeType = isPng ? "image/png" : "image/webp";
  const key = `studio/watermarks/${id}.${isPng ? "png" : "webp"}`;
  try {
    await uploadFile(
      { key, body: bytes, contentType: mimeType, galleryId: id, mediaId: id },
      provider,
    );
    await prisma.$transaction(async (tx) => {
      await tx.watermarkAsset.create({
        data: {
          id,
          storageKey: key,
          storageProvider:
            provider === "local-postgres"
              ? "LOCAL_POSTGRES"
              : provider.toUpperCase(),
          mimeType,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          width: metadata.width,
          height: metadata.height,
          position,
          scale,
          presets: mergedPresets,
        },
      });
      await tx.studioSettings.upsert({
        where: { id: 1 },
        create: { id: 1, currentWatermarkId: id },
        update: { currentWatermarkId: id },
      });
      await tx.adminAuditEvent.create({
        data: {
          adminId: admin.id,
          action: "studio.watermark.update",
          targetId: id,
        },
      });
    });
    return Response.json({ success: true });
  } catch (error) {
    console.error(
      "Watermark update failed.",
      error?.code || error?.name || "unknown",
    );
    return Response.json(
      { error: "Watermark could not be saved." },
      { status: 503 },
    );
  }
}

export async function DELETE(request) {
  const admin = await getCurrentAdmin();
  if (!admin) return Response.json({ error: "Unauthorized." }, { status: 401 });
  if (!isSameSiteOrigin(request.headers.get("origin")))
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  await prisma.$transaction(async (tx) => {
    await tx.studioSettings.upsert({
      where: { id: 1 },
      create: { id: 1 },
      update: { currentWatermarkId: null },
    });
    await tx.adminAuditEvent.create({
      data: { adminId: admin.id, action: "studio.watermark.remove" },
    });
  });
  return Response.json({ success: true });
}
