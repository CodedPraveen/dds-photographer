import { NextResponse } from "next/server";

import { prisma } from "@/features/admin/server/prisma";
import { grantDevelopmentConsent, registerDevelopmentGallery, registerDevelopmentParticipant } from "@/features/private-gallery/server/face-search-client.mjs";
import { getAuthorizedGalleryVisitor, resolveGalleryToken } from "@/features/private-gallery/server/gallery-access";

export async function POST(_request, { params }) {
  const { token } = await params;
  const gallery = await resolveGalleryToken(token);
  if (!gallery) return NextResponse.json({ error: "Gallery unavailable." }, { status: 404 });
  const visitor = await getAuthorizedGalleryVisitor(gallery.id);
  if (!visitor) return NextResponse.json({ error: "Gallery access required." }, { status: 401 });
  if (process.env.FACE_SEARCH_LOCAL_ENABLED !== "true" || !gallery.id.startsWith("dev-face-")) return NextResponse.json({ error: "Face search is unavailable." }, { status: 403 });
  const participantId = process.env.FACE_SEARCH_LOCAL_PARTICIPANT_ID;
  const authorizationRef = process.env.FACE_SEARCH_LOCAL_AUTHORIZATION_REF;
  const galleryAuthorizationRef = process.env.FACE_SEARCH_LOCAL_GALLERY_AUTHORIZATION_REF;
  if (!participantId || !authorizationRef || !galleryAuthorizationRef) return NextResponse.json({ error: "Development face-search authorization is not configured." }, { status: 503 });
  try {
    await registerDevelopmentGallery(gallery.id, galleryAuthorizationRef);
    await registerDevelopmentParticipant(participantId, authorizationRef);
    const granted = await grantDevelopmentConsent(gallery.id, participantId, "dds-development-v1");
    await prisma.galleryFaceSearchConsent.updateMany({ where: { galleryId: gallery.id, visitorId: visitor.id, active: true }, data: { active: false, withdrawnAt: new Date() } });
    const consent = await prisma.galleryFaceSearchConsent.create({ data: { galleryId: gallery.id, visitorId: visitor.id, participantId, developmentConsentId: granted.consent_id, authorizationRef, noticeVersion: "dds-development-v1" } });
    return NextResponse.json({ consentId: consent.id, status: "consented" });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Consent could not be recorded." }, { status: 503 });
  }
}
