import { redirect } from "next/navigation";

import { StorefrontManager } from "@/features/admin/components/StorefrontManager";
import { requireAdmin } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";

export default async function StorefrontPage() {
  const admin = await requireAdmin();
  if (admin.role !== "MASTER_ADMIN") redirect("/admin");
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
