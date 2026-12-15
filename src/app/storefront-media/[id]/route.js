import { prisma } from "@/features/admin/server/prisma";
import { canServeStorefrontImage, smallKey } from "@/features/storefront/server/image-utils.mjs";
import { downloadFile } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(request, { params }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const url = new URL(request.url);
  try {
    // Only a StorefrontImage row can authorize a key; gallery IDs never reach storage.
    const image = await prisma.storefrontImage.findUnique({ where: { id } });
    if (!canServeStorefrontImage(image, id, url.searchParams.get("v")))
      return new Response(null, { status: 404 });
    const size = url.searchParams.get("size");
    if (size && size !== "small") return new Response(null, { status: 404 });
    const key = size === "small" ? smallKey(image.storageKey) : image.storageKey;
    const bytes = await downloadFile(key, image.storageProvider);
    return new Response(bytes, { headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(bytes.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    console.error("Storefront media delivery failed.", error?.code || error?.name || "unknown");
    return new Response(null, { status: 404 });
  }
}
