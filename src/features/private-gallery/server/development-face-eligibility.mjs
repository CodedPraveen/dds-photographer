const FACE_SEARCH_MODES = new Set(["FACE_SEARCH", "VIP_FACE_SEARCH"]);

export function isDevelopmentFaceSearchGallery(gallery, environment = process.env) {
  return Boolean(
    gallery &&
      FACE_SEARCH_MODES.has(gallery.accessMode) &&
      environment.NODE_ENV !== "production" &&
      environment.FACE_SEARCH_ENABLED !== "true" &&
      environment.FACE_SEARCH_LOCAL_ENABLED === "true" &&
      environment.FACE_SEARCH_SERVICE_URL &&
      environment.FACE_SEARCH_SERVICE_SECRET &&
      environment.FACE_SEARCH_LOCAL_AUTHORIZATION_REF &&
      environment.FACE_SEARCH_LOCAL_GALLERY_AUTHORIZATION_REF &&
      environment.FACE_SEARCH_LOCAL_PARTICIPANT_ID,
  );
}

export function isDevelopmentFaceSearchMode(accessMode) {
  return FACE_SEARCH_MODES.has(accessMode);
}
