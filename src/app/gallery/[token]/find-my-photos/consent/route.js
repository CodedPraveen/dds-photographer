import { NextResponse } from "next/server";

import { prisma } from "@/features/admin/server/prisma";
import { isDevelopmentFaceSearchGallery } from "@/features/private-gallery/server/development-face-eligibility.mjs";
import {
  grantDevelopmentConsent,
  registerDevelopmentGallery,
  registerDevelopmentParticipant,
} from "@/features/private-gallery/server/face-search-client.mjs";
import {
  FACE_SEARCH_NOTICE_VERSION,
  getFaceSearchAccessError,
} from "@/features/private-gallery/server/find-my-photos-contract.mjs";
import {
  getAuthorizedGalleryVisitor,
  resolveGalleryToken,
} from "@/features/private-gallery/server/gallery-access";

export async function POST(_request, { params }) {
  const { token } = await params;
  const gallery = await resolveGalleryToken(token);
  const visitor = gallery
    ? await getAuthorizedGalleryVisitor(gallery.id)
    : null;
  const accessError = getFaceSearchAccessError({
    gallery,
    visitor,
    localEnabled: process.env.FACE_SEARCH_LOCAL_ENABLED === "true",
    developmentEligible: isDevelopmentFaceSearchGallery(gallery),
  });
  if (accessError)
    return NextResponse.json(
      { error: accessError.error },
      { status: accessError.status },
    );
  const participantId = visitor ? `dev-participant-${visitor.id}` : null;
  const authorizationRef = process.env.FACE_SEARCH_LOCAL_AUTHORIZATION_REF;
  const galleryAuthorizationRef =
    process.env.FACE_SEARCH_LOCAL_GALLERY_AUTHORIZATION_REF;
  if (!participantId || !authorizationRef || !galleryAuthorizationRef)
    return NextResponse.json(
      { error: "Development face-search authorization is not configured." },
      { status: 503 },
    );
  try {
    await registerDevelopmentGallery(gallery.id, galleryAuthorizationRef);
    await registerDevelopmentParticipant(participantId, authorizationRef);
    const granted = await grantDevelopmentConsent(
      gallery.id,
      participantId,
      FACE_SEARCH_NOTICE_VERSION,
    );
    await prisma.galleryFaceSearchConsent.updateMany({
      where: { galleryId: gallery.id, visitorId: visitor.id, active: true },
      data: { active: false, withdrawnAt: new Date() },
    });
    const consent = await prisma.galleryFaceSearchConsent.create({
      data: {
        galleryId: gallery.id,
        visitorId: visitor.id,
        participantId,
        developmentConsentId: granted.consent_id,
        authorizationRef,
        noticeVersion: FACE_SEARCH_NOTICE_VERSION,
      },
    });
    return NextResponse.json({ consentId: consent.id, status: "consented" });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || "Consent could not be recorded." },
      { status: 503 },
    );
  }
}
