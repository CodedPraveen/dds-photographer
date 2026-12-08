import { NextResponse } from "next/server";

import { prisma } from "@/features/admin/server/prisma";
import { isDevelopmentFaceSearchGallery } from "@/features/private-gallery/server/development-face-eligibility.mjs";
import {
  normalizeDevelopmentImage,
  searchDevelopmentGallery,
  SelfieDimensionsError,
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
const selfieErrorCodes = new Set([
  "invalid_selfie",
  "no_face",
  "single_face_required",
  "embedding_failed",
]);

function searchErrorResponse(code, status) {
  return NextResponse.json({ code }, { status });
}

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
    return searchErrorResponse(
      "face_search_consent_required",
      accessError.status,
    );
  const contentType = request.headers.get("content-type");
  if (
    contentType?.split(";", 1)[0].trim().toLowerCase() !== "multipart/form-data"
  ) {
    return searchErrorResponse("invalid_selfie_request", 400);
  }
  let form;
  try {
    form = await request.formData();
  } catch {
    return searchErrorResponse("invalid_selfie_request", 400);
  }
  const file = form.get("selfie");
  if (!isValidSelfieFile(file))
    return searchErrorResponse("invalid_selfie_upload", 422);
  let selfie;
  try {
    selfie = await normalizeDevelopmentImage(
      Buffer.from(await file.arrayBuffer()),
    );
  } catch (error) {
    return error instanceof SelfieDimensionsError
      ? searchErrorResponse("selfie_dimensions_exceeded", 422)
      : searchErrorResponse("invalid_selfie", 422);
  }
  try {
    const result = await searchDevelopmentGallery({
      galleryId: gallery.id,
      participantId: consent.participantId,
      consentId: consent.developmentConsentId,
      bytes: selfie,
    });
    if (result.gallery_id !== gallery.id || !Array.isArray(result.matches)) {
      return searchErrorResponse("face_search_unavailable", 503);
    }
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
    if (error.status === 422 && selfieErrorCodes.has(error.code))
      return searchErrorResponse(error.code, 422);
    if (
      error.status === 422 &&
      error.code === "active development face-search consent required"
    )
      return searchErrorResponse("face_search_consent_required", 403);
    if (error.status === 503 && error.code === "face_detector_unavailable")
      return searchErrorResponse(error.code, 503);
    if (error.code === "service_timeout")
      return searchErrorResponse("face_search_timeout", 503);
    return searchErrorResponse("face_search_unavailable", 503);
  }
}
