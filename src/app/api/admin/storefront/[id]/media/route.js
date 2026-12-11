import { getCurrentAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";
import { smallKey } from "@/features/storefront/server/image-utils.mjs";
import { downloadFile } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(_request, { params }) {
  if (!(await getCurrentAdmin())) return new Response(null, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  try {
    const image = await prisma.storefrontImage.findUnique({ where: { id } });
    if (!image || !image.storageKey.startsWith(`storefront/${id}/`)) return new Response(null, { status: 404 });
    const bytes = await downloadFile(smallKey(image.storageKey), image.storageProvider);
    return new Response(bytes, { headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    console.error("Storefront admin preview failed.", error?.code || error?.name || "unknown");
    return new Response(null, { status: 404 });
  }
}
