import { StorefrontManager } from "@/features/admin/components/StorefrontManager";
import { requireAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";

export default async function StorefrontPage() {
  await requireAdmin();
  let images = [];
  let unavailable = false;
  try {
    images = await prisma.storefrontImage.findMany({ orderBy: [{ section: "asc" }, { sortOrder: "asc" }] });
  } catch (error) {
    unavailable = true;
    console.error("Storefront admin data unavailable.", error?.code || error?.name || "unknown");
  }
  return <StorefrontManager initialImages={images.map((image) => ({ ...image, createdAt: image.createdAt.toISOString(), updatedAt: image.updatedAt.toISOString() }))} unavailable={unavailable} />;
}
