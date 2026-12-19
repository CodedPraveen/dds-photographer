import { NextResponse } from "next/server";

import { getCurrentAdmin } from "@/features/admin/server/auth";
import { requireGalleryManagement } from "@/features/admin/server/gallery-authorization.mjs";
import { prisma } from "@/features/admin/server/prisma";
import { createUploadSession } from "@/features/admin/server/upload-sessions";
import { isSameSiteOrigin } from "@/lib/url/is-same-origin";

export const runtime = "nodejs";

export async function POST(request, { params }) {
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const galleryAccess = await requireGalleryManagement(prisma, admin, (await params).id);
  if (galleryAccess.error) return NextResponse.json({ error: galleryAccess.error }, { status: galleryAccess.status });
  if (!isSameSiteOrigin(request.headers.get("origin")))
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request." },
      { status: 400 },
    );
  }
  try {
    const result = await createUploadSession({
      galleryId: (await params).id,
      files: body?.files,
    });
    if (result.error)
      return NextResponse.json(
        { error: result.error },
        { status: result.status },
      );
    return NextResponse.json(result, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Upload session creation failed:", error);
    return NextResponse.json(
      { error: "Upload authorization is unavailable." },
      { status: 503 },
    );
  }
}
