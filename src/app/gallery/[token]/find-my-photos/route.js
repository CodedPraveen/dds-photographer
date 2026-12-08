import { NextResponse } from "next/server";

import { prisma } from "@/features/admin/server/prisma";
import { isDevelopmentFaceSearchGallery } from "@/features/private-gallery/server/development-face-eligibility.mjs";
import {
  normalizeDevelopmentImage,
  searchDevelopmentGallery,
} from "@/features/private-gallery/server/face-search-client.mjs";
import {
  getFaceSearchAccessError,
  isValidSelfieFile,
  mapCurrentGalleryMatches,
} from "@/features/private-gallery/server/find-my-photos-contract.mjs";
import {
  getAuthorizedGalleryVisitor,
  grantFaceSearchResults,
  resolveGalleryToken,
} from "@/features/private-gallery/server/gallery-access";
import { selectCurrentGalleryMatches } from "@/features/private-gallery/server/search-results.mjs";

export const dynamic = "force-dynamic";

const enabled = () => process.env.FACE_SEARCH_LOCAL_ENABLED === "true";

export async function POST(request, { params }) {
  const { token } = await params;
  const gallery = await resolveGalleryToken(token);
  const visitor = gallery
    ? await getAuthorizedGalleryVisitor(gallery.id)
    : null;
  const baseAccessError = getFaceSearchAccessError({
    gallery,
    visitor,
    localEnabled: enabled(),
    developmentEligible: isDevelopmentFaceSearchGallery(gallery),
  });
  if (baseAccessError)
    return NextResponse.json(
      { error: baseAccessError.error },
      { status: baseAccessError.status },
    );
  const consent =
    gallery && visitor
      ? await prisma.galleryFaceSearchConsent.findFirst({
          where: {
            galleryId: gallery.id,
            visitorId: visitor.id,
            active: true,
            withdrawnAt: null,
          },
        })
      : null;
  const accessError = getFaceSearchAccessError({
    gallery,
    visitor,
    localEnabled: enabled(),
    developmentEligible: isDevelopmentFaceSearchGallery(gallery),
    consent,
    requireConsent: true,
  });
  if (accessError)
    return NextResponse.json(
      { error: accessError.error },
      { status: accessError.status },
    );
  const form = await request.formData();
  const file = form.get("selfie");
  if (!isValidSelfieFile(file))
    return NextResponse.json({ error: "Invalid selfie." }, { status: 422 });
  try {
    let selfie;
    try {
      selfie = await normalizeDevelopmentImage(
        Buffer.from(await file.arrayBuffer()),
      );
    } catch {
      return NextResponse.json(
        { error: "Invalid selfie image." },
        { status: 422 },
      );
    }
    const result = await searchDevelopmentGallery({
      galleryId: gallery.id,
      participantId: consent.participantId,
      consentId: consent.developmentConsentId,
      bytes: selfie,
    });
    const mappings = await prisma.developmentMediaMapping.findMany({
      where: { galleryId: gallery.id, indexingStatus: "INDEXED" },
    });
    const mediaRows = await prisma.galleryMedia.findMany({
      where: { galleryId: gallery.id },
      include: { trash: true },
    });
    const lifecycles = await prisma.mediaLifecycle.findMany({
      where: { galleryId: gallery.id },
    });
    const lifecycleByMediaId = new Map(
      lifecycles.map((lifecycle) => [lifecycle.mediaId, lifecycle]),
    );
    const media = mediaRows.map((item) => ({
      ...item,
      lifecycle: lifecycleByMediaId.get(item.id) || null,
    }));
    const matches = mapCurrentGalleryMatches({
      galleryId: gallery.id,
      result,
      mappings,
      media,
      selectMatches: selectCurrentGalleryMatches,
    });
    await grantFaceSearchResults({
      galleryId: gallery.id,
      visitorId: visitor.id,
      consentId: consent.id,
      mediaIds: matches.map((match) => match.id),
    });
    return NextResponse.json({
      evaluationOnly: false,
      galleryId: gallery.id,
      model: result.model,
      matches,
    });
  } catch (error) {
    const status =
      error.status === 422 ? 422 : error.status === 403 ? 403 : 503;
    return NextResponse.json(
      { error: error.message || "Face search failed." },
      { status },
    );
  }
}
