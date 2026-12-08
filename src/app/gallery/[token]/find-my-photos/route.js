import { NextResponse } from "next/server";

import { prisma } from "@/features/admin/server/prisma";
import { searchDevelopmentGallery } from "@/features/private-gallery/server/face-search-client.mjs";
import { getAuthorizedGalleryVisitor, resolveGalleryToken } from "@/features/private-gallery/server/gallery-access";
import { selectCurrentGalleryMatches } from "@/features/private-gallery/server/search-results.mjs";

export const dynamic = "force-dynamic";

const enabled = () => process.env.FACE_SEARCH_LOCAL_ENABLED === "true";

export async function POST(request, { params }) {
  const { token } = await params;
  const gallery = await resolveGalleryToken(token);
  if (!gallery) return NextResponse.json({ error: "Gallery unavailable." }, { status: 404 });
  const visitor = await getAuthorizedGalleryVisitor(gallery.id);
  if (!visitor) return NextResponse.json({ error: "Gallery access required." }, { status: 401 });
  if (!enabled() || !gallery.id.startsWith("dev-face-")) return NextResponse.json({ error: "Face search is unavailable." }, { status: 403 });
  const consent = await prisma.galleryFaceSearchConsent.findFirst({ where: { galleryId: gallery.id, visitorId: visitor.id, active: true, withdrawnAt: null } });
  if (!consent) return NextResponse.json({ error: "Separate face-search consent is required." }, { status: 403 });
  const form = await request.formData();
  const file = form.get("selfie");
  if (!file || typeof file.arrayBuffer !== "function" || file.size <= 0 || file.size > 10 * 1024 * 1024) return NextResponse.json({ error: "Invalid selfie." }, { status: 422 });
  try {
    const result = await searchDevelopmentGallery({ galleryId: gallery.id, participantId: consent.participantId, consentId: consent.developmentConsentId, bytes: Buffer.from(await file.arrayBuffer()) });
    const mappings = await prisma.developmentMediaMapping.findMany({ where: { galleryId: gallery.id, indexingStatus: "INDEXED" } });
    const appMatches = result.matches.map((match) => {
      const mapping = mappings.find((item) => item.pythonMediaId === match.media_id && item.pythonGalleryId === result.gallery_id && item.mediaRevision === match.media_revision);
      return mapping ? { ...match, mediaId: mapping.mediaId, galleryId: gallery.id, mediaRevision: mapping.mediaRevision } : null;
    }).filter(Boolean);
    const media = await prisma.galleryMedia.findMany({ where: { galleryId: gallery.id }, include: { trash: true, lifecycle: true } });
    const matches = selectCurrentGalleryMatches({ galleryId: gallery.id, matches: appMatches, media });
    return NextResponse.json({ evaluationOnly: false, galleryId: gallery.id, model: result.model, matches });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Face search failed." }, { status: 503 });
  }
}
