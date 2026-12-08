import {
  MAX_SELFIE_SIZE,
  SUPPORTED_SELFIE_TYPES,
} from "../server/find-my-photos-contract.mjs";

const SUPPORTED_SELFIE_TYPE_SET = new Set(SUPPORTED_SELFIE_TYPES);

export function validateSelfieFile(file) {
  if (!file) return "Choose a selfie to search this gallery.";
  if (
    !SUPPORTED_SELFIE_TYPE_SET.has(file.type) ||
    file.size <= 0 ||
    file.size > MAX_SELFIE_SIZE
  ) {
    return "Choose a JPEG, PNG, or WebP image under 10 MB.";
  }
  return "";
}

export function getGalleryMediaUrl(token, mediaId) {
  return `/gallery/${encodeURIComponent(token)}/media/${encodeURIComponent(mediaId)}`;
}

export function canSubmitSearch({ consentState, selectedFile, searchStatus }) {
  return (
    consentState === "consented" &&
    Boolean(selectedFile) &&
    searchStatus !== "loading"
  );
}

export function getFaceSearchUiError(status, body = {}) {
  if (status === 401)
    return "Your gallery access has expired. Reopen the gallery link to continue.";
  if (status === 404) return "This gallery is no longer available.";
  if (status === 403)
    return body.error || "Face-search consent is required before searching.";
  if (status === 422) return body.error || "Choose a valid selfie image.";
  return (
    body.error ||
    "Face search is temporarily unavailable. Please try again later."
  );
}
