import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import sharp from "sharp";

import { getCurrentAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";
import { MAX_UPLOAD_BYTES,smallKey, validateUpload, validSlot } from "@/features/storefront/server/image-utils.mjs";
import { deleteFile, uploadFile } from "@/lib/storage";
import { getStorageProvider } from "@/lib/storage/storage-config";
import { isSameSiteOrigin } from "@/lib/url/is-same-origin";

export const runtime = "nodejs";

async function authorize(request, mutation = true) {
  const admin = await getCurrentAdmin();
  if (!admin) return { response: Response.json({ error: "Unauthorized." }, { status: 401 }) };
  const origin = request.headers.get("origin");
  const sameOriginBrowserRequest = !origin && request.headers.get("sec-fetch-site") === "same-origin";
  if (mutation && !isSameSiteOrigin(origin) && !sameOriginBrowserRequest)
    return { response: Response.json({ error: "Invalid request origin." }, { status: 403 }) };
  return { admin };
}

function providerEnum(provider) {
  return provider === "local-postgres" ? "LOCAL_POSTGRES" : provider.toUpperCase();
}

async function removeObjects(image) {
  if (!image?.storageKey?.startsWith(`storefront/${image.id}/`)) return;
  const provider = image.storageProvider;
  await Promise.allSettled([deleteFile(image.storageKey, provider), deleteFile(smallKey(image.storageKey), provider)]);
}

export async function GET(request) {
  const auth = await authorize(request, false);
  if (auth.response) return auth.response;
  const images = await prisma.storefrontImage.findMany({ orderBy: [{ section: "asc" }, { sortOrder: "asc" }] });
  return Response.json({ images });
}

export async function POST(request) {
  const auth = await authorize(request);
  if (auth.response) return auth.response;
  try {
    const form = await request.formData();
    const section = String(form.get("section") || "");
    const slotKey = String(form.get("slotKey") || "");
    const title = String(form.get("title") || "").trim();
    const altText = String(form.get("altText") || "").trim();
    const file = form.get("image");
    if (!validSlot(section, slotKey) || title.length > 200 || !altText || altText.length > 500)
      return Response.json({ error: "Choose a valid slot and provide alt text (up to 500 characters)." }, { status: 400 });
    if (!(file instanceof File) || !file.size || file.size > MAX_UPLOAD_BYTES)
      return Response.json({ error: "Choose a JPG, PNG or WebP image up to 15 MB." }, { status: 400 });
    const bytes = Buffer.from(await file.arrayBuffer());
    const metadata = await sharp(bytes, { failOn: "error", limitInputPixels: 64_000_000 }).metadata();
    validateUpload(bytes, metadata);
    const [main, small] = await Promise.all([2400, 800].map((size) =>
      sharp(bytes, { failOn: "error", limitInputPixels: 64_000_000 }).rotate()
        .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 85 }).toBuffer({ resolveWithObject: true })));
    const existing = await prisma.storefrontImage.findUnique({ where: { section_slotKey: { section, slotKey } } });
    const id = existing?.id || randomUUID();
    const key = `storefront/${id}/${randomUUID()}.webp`;
    const provider = getStorageProvider();
    const options = { contentType: "image/webp", galleryId: id, mediaId: id };
    try {
      await uploadFile({ ...options, key, body: main.data }, provider);
      await uploadFile({ ...options, key: smallKey(key), body: small.data }, provider);
      const image = await prisma.$transaction(async (tx) => {
        const saved = await tx.storefrontImage.upsert({
          where: { section_slotKey: { section, slotKey } },
          create: { id, section, slotKey, title, altText, storageKey: key, storageProvider: providerEnum(provider), mimeType: "image/webp", width: main.info.width, height: main.info.height, sizeBytes: main.data.length, sortOrder: Number(slotKey.match(/\d+$/)?.[0] || 0), isActive: true },
          update: { title, altText, storageKey: key, storageProvider: providerEnum(provider), mimeType: "image/webp", width: main.info.width, height: main.info.height, sizeBytes: main.data.length, isActive: true },
        });
        await tx.adminAuditEvent.create({ data: { adminId: auth.admin.id, action: existing ? "storefront.image.replace" : "storefront.image.upload", targetId: id, metadata: { section, slotKey } } });
        return saved;
      });
      revalidatePath("/");
      if (existing) await removeObjects(existing);
      return Response.json({ image, url: `/storefront-media/${id}?v=${image.updatedAt.getTime()}` });
    } catch (error) {
      await removeObjects({ id, storageKey: key, storageProvider: providerEnum(provider) });
      throw error;
    }
  } catch (error) {
    if (error instanceof Error && /^(Choose|The file|Image long edge)/.test(error.message))
      return Response.json({ error: error.message }, { status: 400 });
    console.error("Storefront upload failed.", error?.code || error?.name || "unknown");
    return Response.json({ error: "Image could not be saved." }, { status: 503 });
  }
}

export async function PATCH(request) {
  const auth = await authorize(request);
  if (auth.response) return auth.response;
  let body;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid JSON." }, { status: 400 }); }
  const { id, altText, isActive, sortOrder } = body || {};
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id) ||
      (altText === undefined && isActive === undefined && sortOrder === undefined) ||
      (altText !== undefined && (typeof altText !== "string" || !altText.trim() || altText.length > 500)) ||
      (isActive !== undefined && typeof isActive !== "boolean") ||
      (sortOrder !== undefined && (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 20)))
    return Response.json({ error: "Invalid storefront update." }, { status: 400 });
  try {
    const image = await prisma.$transaction(async (tx) => {
      const current = await tx.storefrontImage.findUnique({ where: { id } });
      if (!current || (sortOrder !== undefined && !["PORTFOLIO", "HERO"].includes(current.section))) return null;
      const updated = await tx.storefrontImage.update({ where: { id }, data: { ...(altText !== undefined ? { altText: altText.trim() } : {}), ...(isActive !== undefined ? { isActive } : {}), ...(sortOrder !== undefined ? { sortOrder } : {}) } });
      await tx.adminAuditEvent.create({ data: { adminId: auth.admin.id, action: sortOrder !== undefined ? "storefront.image.reorder" : isActive !== undefined ? "storefront.image.toggle" : "storefront.image.alt_text", targetId: id, metadata: { section: current.section, slotKey: current.slotKey } } });
      return updated;
    });
    if (!image) return Response.json({ error: "Image not found." }, { status: 404 });
    revalidatePath("/");
    return Response.json({ image });
  } catch (error) {
    console.error("Storefront update failed.", error?.code || error?.name || "unknown");
    return Response.json({ error: "Image could not be updated." }, { status: 503 });
  }
}

export async function DELETE(request) {
  const auth = await authorize(request);
  if (auth.response) return auth.response;
  let body;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid JSON." }, { status: 400 }); }
  if (typeof body?.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id))
    return Response.json({ error: "Invalid image ID." }, { status: 400 });
  try {
    const image = await prisma.$transaction(async (tx) => {
      const current = await tx.storefrontImage.findUnique({ where: { id: body.id } });
      if (!current) return null;
      await tx.storefrontImage.delete({ where: { id: body.id } });
      await tx.adminAuditEvent.create({ data: { adminId: auth.admin.id, action: "storefront.image.remove", targetId: body.id, metadata: { section: current.section, slotKey: current.slotKey } } });
      return current;
    });
    if (!image) return Response.json({ error: "Image not found." }, { status: 404 });
    revalidatePath("/");
    await removeObjects(image);
    return Response.json({ success: true });
  } catch (error) {
    console.error("Storefront removal failed.", error?.code || error?.name || "unknown");
    return Response.json({ error: "Image could not be removed." }, { status: 503 });
  }
}
