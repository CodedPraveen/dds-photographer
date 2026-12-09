import { getCurrentAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";
import { downloadFile } from "@/lib/storage";

export async function GET() {
  if (!(await getCurrentAdmin()))
    return new Response("Unauthorized", { status: 401 });
  const settings = await prisma.studioSettings.findUnique({
    where: { id: 1 },
    include: { currentWatermark: true },
  });
  const asset = settings?.currentWatermark;
  if (!asset) return new Response("Not found", { status: 404 });
  try {
    return new Response(
      await downloadFile(asset.storageKey, asset.storageProvider),
      {
        headers: {
          "Content-Type": asset.mimeType,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  } catch {
    return new Response("Unavailable", { status: 503 });
  }
}
