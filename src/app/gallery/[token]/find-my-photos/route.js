import { NextResponse } from "next/server";

import { getAuthorizedGalleryVisitor, resolveGalleryToken } from "@/features/private-gallery/server/gallery-access";
import { rejectProductionSearch } from "@/features/private-gallery/server/search-boundary.mjs";

export const dynamic = "force-dynamic";

export async function POST(_request, { params }) {
  const { token } = await params;
  const gallery = await resolveGalleryToken(token);
  if (!gallery) return NextResponse.json({ error: "Gallery unavailable." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  const visitor = await getAuthorizedGalleryVisitor(gallery.id);
  if (!visitor) return NextResponse.json({ error: "Gallery access required." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const result = rejectProductionSearch();
  return NextResponse.json({ error: result.error }, { status: result.status, headers: { "Cache-Control": "no-store" } });
}
