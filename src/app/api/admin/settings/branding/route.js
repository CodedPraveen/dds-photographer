import { randomUUID } from "node:crypto";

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
  const displayName = String(form.get("displayName") || "").trim();
  const contactText = String(form.get("contactText") || "").trim();
  if (!displayName || displayName.length > 80 || contactText.length > 120)
    return Response.json(
      { error: "Check the studio name and contact text lengths." },
      { status: 400 },
    );
  const logo = form.get("logo");
  const update = { displayName, contactText: contactText || null };
  if (logo instanceof File && logo.size > 0) {
    if (logo.size > 2 * 1024 * 1024)
      return Response.json(
        { error: "Logo must be at most 2 MB." },
        { status: 400 },
      );
    const bytes = Buffer.from(await logo.arrayBuffer());
    const isPng = bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const isWebp =
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP";
    if (!isPng && !isWebp)
      return Response.json(
        { error: "Choose a PNG or WebP logo." },
        { status: 400 },
      );
    try {
      const metadata = await sharp(bytes, { failOn: "error" }).metadata();
      if (
        !metadata.width ||
        !metadata.height ||
        metadata.width > 4000 ||
        metadata.height > 4000
      )
        throw new Error("Invalid logo dimensions.");
      const id = randomUUID();
      const provider = getStorageProvider();
      const key = `studio/logos/${id}.${isPng ? "png" : "webp"}`;
      const mimeType = isPng ? "image/png" : "image/webp";
      await uploadFile(
        { key, body: bytes, contentType: mimeType, galleryId: id, mediaId: id },
        provider,
      );
      update.logoObjectKey = key;
      update.logoStorageProvider =
        provider === "local-postgres"
          ? "LOCAL_POSTGRES"
          : provider.toUpperCase();
      update.logoMimeType = mimeType;
    } catch {
      return Response.json(
        { error: "Logo could not be saved." },
        { status: 503 },
      );
    }
  }
  await prisma.$transaction(async (tx) => {
    await tx.studioSettings.upsert({
      where: { id: 1 },
      create: { id: 1, ...update },
      update,
    });
    await tx.adminAuditEvent.create({
      data: { adminId: admin.id, action: "studio.branding.update" },
    });
  });
  return Response.json({ success: true });
}
