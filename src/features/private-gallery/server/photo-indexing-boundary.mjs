const DISABLED_MESSAGE = "Photo indexing is disabled.";

export function isPhotoIndexingEnabled() {
  return false;
}

export function buildPhotoIndexingEvent({
  galleryId,
  mediaId,
  mediaRevision,
  eventType,
  idempotencyKey,
}) {
  if (![galleryId, mediaId, mediaRevision, eventType, idempotencyKey].every(
    (value) => typeof value === "string" && value.length > 0,
  )) {
    throw new TypeError("Gallery, media, revision, event, and idempotency key are required.");
  }
  if (!['created', 'replaced', 'deleted'].includes(eventType)) {
    throw new TypeError("Unsupported media lifecycle event.");
  }
  return Object.freeze({
    galleryId,
    mediaId,
    mediaRevision,
    eventType,
    idempotencyKey,
    featureEnabled: false,
  });
}

export function publishPhotoIndexingEvent() {
  return { accepted: false, disabled: true, reason: DISABLED_MESSAGE };
}
