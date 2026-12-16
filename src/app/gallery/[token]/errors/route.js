import { NextResponse } from "next/server";

import { prisma } from "@/features/admin/server/prisma";
import {
  getAuthorizedGalleryVisitor,
  resolveGalleryToken,
} from "@/features/private-gallery/server/gallery-access";
import { recordGalleryError } from "@/features/private-gallery/server/gallery-error-log.mjs";

const SAFE_CODE = /^[a-z0-9_:-]{1,80}$/;

export async function POST(request, { params }) {
  const { token } = await params;
  const gallery = await resolveGalleryToken(token);
  const visitor = gallery
    ? await getAuthorizedGalleryVisitor(gallery.id)
    : null;
  if (!gallery || !visitor) {
    return NextResponse.json({ error: "Gallery unavailable." }, { status: 404 });
  }
  const body = await request.json().catch(() => ({}));
  const code = typeof body?.code === "string" ? body.code : "client_error";
  if (!SAFE_CODE.test(code)) {
    return NextResponse.json({ error: "Invalid error code." }, { status: 400 });
  }
  await recordGalleryError(prisma, {
    galleryId: gallery.id,
    source: "client",
    code,
    route: "/gallery/[token]",
    status: Number.isInteger(body?.status) ? body.status : null,
  });
  return NextResponse.json({ recorded: true });
}
