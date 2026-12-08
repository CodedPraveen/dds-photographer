import { NextResponse } from "next/server";

import { prisma } from "@/features/admin/server/prisma";
import { isDevelopmentFaceSearchGallery } from "@/features/private-gallery/server/development-face-eligibility.mjs";
import { withdrawDevelopmentConsent } from "@/features/private-gallery/server/face-search-client.mjs";
import { getFaceSearchAccessError } from "@/features/private-gallery/server/find-my-photos-contract.mjs";
import {
  getAuthorizedGalleryVisitor,
  resolveGalleryToken,
} from "@/features/private-gallery/server/gallery-access";

export const dynamic = "force-dynamic";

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

  const consent = await prisma.galleryFaceSearchConsent.findFirst({
    where: {
      galleryId: gallery.id,
      visitorId: visitor.id,
      active: true,
      withdrawnAt: null,
    },
  });
  if (!consent)
    return NextResponse.json({ status: "withdrawn", idempotent: true });

  try {
    await withdrawDevelopmentConsent(consent.developmentConsentId);
    await prisma.galleryFaceSearchConsent.update({
      where: { id: consent.id },
      data: { active: false, withdrawnAt: new Date() },
    });
    const { grantFaceSearchResults } = await import(
      "@/features/private-gallery/server/gallery-access"
    );
    await grantFaceSearchResults({
      galleryId: gallery.id,
      visitorId: visitor.id,
      consentId: consent.id,
      mediaIds: [],
    });
    return NextResponse.json({ status: "withdrawn", idempotent: false });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || "Face-search withdrawal failed." },
      { status: 503 },
    );
  }
}
