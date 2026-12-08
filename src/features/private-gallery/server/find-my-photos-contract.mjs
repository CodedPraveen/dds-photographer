export const FACE_SEARCH_NOTICE_VERSION = "dds-development-v1";
export const MAX_SELFIE_SIZE = 10 * 1024 * 1024;
export const SUPPORTED_SELFIE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function getFaceSearchAccessError({
  gallery,
  visitor,
  localEnabled,
  developmentEligible = false,
  consent,
  requireConsent = false,
}) {
  if (!gallery) return { status: 404, error: "Gallery unavailable." };
  if (!visitor) return { status: 401, error: "Gallery access required." };
  if (!localEnabled || !developmentEligible) {
    return { status: 403, error: "Face search is unavailable." };
  }
  if (requireConsent && !consent) {
    return {
      status: 403,
      error: "Separate face-search consent is required.",
    };
  }
  return null;
}

export function isValidSelfieFile(file) {
  return Boolean(
    file &&
    typeof file.arrayBuffer === "function" &&
    SUPPORTED_SELFIE_TYPES.includes(file.type) &&
    file.size > 0 &&
    file.size <= MAX_SELFIE_SIZE,
  );
}

export function mapCurrentGalleryMatches({
  galleryId,
  result,
  mappings,
  media,
  selectMatches,
}) {
  const appMatches = (Array.isArray(result?.matches) ? result.matches : [])
    .map((match) => {
      const mapping = mappings.find(
        (item) =>
          item.pythonMediaId === match.media_id &&
          item.pythonGalleryId === result.gallery_id &&
          item.mediaRevision === match.media_revision,
      );

      return mapping
        ? {
            ...match,
            mediaId: mapping.mediaId,
            galleryId,
            mediaRevision: mapping.mediaRevision,
            modelId: result.model?.id,
            modelVersion: result.model?.version,
          }
        : null;
    })
    .filter(Boolean);

  return selectMatches({ galleryId, matches: appMatches, media });
}
