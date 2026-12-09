import {
  MAX_SELFIE_SIZE,
  SUPPORTED_SELFIE_TYPES,
} from "../server/find-my-photos-contract.mjs";

const SUPPORTED_SELFIE_TYPE_SET = new Set(SUPPORTED_SELFIE_TYPES);
const searchErrorMessages = new Map([
  [
    "invalid_selfie_request",
    "The selfie upload could not be read. Choose your selfie again.",
  ],
  ["invalid_selfie_upload", "Choose a JPEG, PNG, or WebP image up to 10 MB."],
  [
    "invalid_selfie",
    "This image could not be read. Try another JPEG, PNG, or WebP selfie.",
  ],
  [
    "selfie_dimensions_exceeded",
    "This image is too large to process. Please choose a smaller image.",
  ],
  ["no_face", "No face was detected. Try a clear, front-facing selfie."],
  ["single_face_required", "Choose a selfie that shows only one face."],
  [
    "embedding_failed",
    "Your selfie could not be analyzed. Try a clear, front-facing selfie.",
  ],
  [
    "face_search_consent_required",
    "Grant face-search consent before searching.",
  ],
  [
    "face_detector_unavailable",
    "The face detector is temporarily unavailable. Please try again.",
  ],
  ["face_search_timeout", "Face search took too long. Please try again."],
]);

export function validateSelfieFile(file) {
  if (!file) return "Choose a selfie to search this gallery.";
  if (
    !SUPPORTED_SELFIE_TYPE_SET.has(file.type) ||
    file.size <= 0 ||
    file.size > MAX_SELFIE_SIZE
  ) {
    return "Choose a JPEG, PNG, or WebP image up to 10 MB.";
  }
  return "";
}

export function getGalleryMediaUrl(token, mediaId, variant = "original") {
  const path = `/gallery/${encodeURIComponent(token)}/media/${encodeURIComponent(mediaId)}`;
  return variant === "original" ? path : `${path}?variant=${variant}`;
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
  const message = searchErrorMessages.get(body?.code);
  if (message) return message;
  if (status === 403)
    return body?.error === "Face search is unavailable."
      ? "Face search is unavailable."
      : "Face-search consent is required before searching.";
  if (status === 422) return "Choose a valid selfie image.";
  return "Face search is temporarily unavailable. Please try again later.";
}
