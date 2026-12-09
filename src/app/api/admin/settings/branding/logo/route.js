import { getCurrentAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";
import { downloadFile } from "@/lib/storage";

export async function GET() {
  if (!(await getCurrentAdmin()))
    return new Response("Unauthorized", { status: 401 });
  const settings = await prisma.studioSettings.findUnique({ where: { id: 1 } });
  if (!settings?.logoObjectKey)
    return new Response("Not found", { status: 404 });
  try {
    return new Response(
      await downloadFile(settings.logoObjectKey, settings.logoStorageProvider),
      {
        headers: {
          "Content-Type": settings.logoMimeType || "image/png",
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  } catch {
    return new Response("Unavailable", { status: 503 });
  }
}
