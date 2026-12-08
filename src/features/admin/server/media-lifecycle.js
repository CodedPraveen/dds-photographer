import { publishPhotoIndexingEvent } from "../../private-gallery/server/photo-indexing-boundary.mjs";

export async function recordMediaCreated(tx, galleryId, mediaId) {
  await tx.mediaLifecycle.create({ data: { galleryId, mediaId } });
  return tx.mediaLifecycleEvent.create({ data: {
    galleryId, mediaId, revision: 1, eventType: "created",
    idempotencyKey: `${mediaId}:1:created`,
  } });
}

export async function recordMediaReplaced(tx, galleryId, mediaId) {
  const current = await tx.mediaLifecycle.findUnique({ where: { mediaId } });
  if (!current || current.galleryId !== galleryId || current.deleted) throw new Error("Media unavailable.");
  const updated = await tx.mediaLifecycle.update({ where: { mediaId }, data: { revision: { increment: 1 } } });
  return tx.mediaLifecycleEvent.create({ data: {
    galleryId, mediaId, revision: updated.revision, eventType: "replaced",
    idempotencyKey: `${mediaId}:${updated.revision}:replaced`,
  } });
}

export async function recordMediaDeleted(tx, galleryId, mediaId) {
  const current = await tx.mediaLifecycle.findUnique({ where: { mediaId } });
  if (!current || current.galleryId !== galleryId) throw new Error("Media unavailable.");
  if (current.deleted) return null;
  const updated = await tx.mediaLifecycle.update({ where: { mediaId }, data: { revision: { increment: 1 }, deleted: true } });
  return tx.mediaLifecycleEvent.create({ data: {
    galleryId, mediaId, revision: updated.revision, eventType: "deleted",
    idempotencyKey: `${mediaId}:${updated.revision}:deleted`,
  } });
}

export async function processMediaLifecycleEvent(db, eventId, now = new Date()) {
  const claimed = await db.mediaLifecycleEvent.updateMany({
    where: { id: eventId, OR: [{ status: "PENDING", availableAt: { lte: now } }, { status: "RETRY", availableAt: { lte: now } }, { status: "PROCESSING", leaseUntil: { lt: now } }] },
    data: { status: "PROCESSING", attempts: { increment: 1 }, leaseUntil: new Date(now.getTime() + 60000) },
  });
  if (claimed.count !== 1) return { status: "not-claimed" };
  const event = await db.mediaLifecycleEvent.findUnique({ where: { id: eventId } });
  try {
    const current = await db.mediaLifecycle.findUnique({ where: { mediaId: event.mediaId } });
    const media = await db.galleryMedia.findFirst({ where: { id: event.mediaId, galleryId: event.galleryId } });
    const stale = !current || current.galleryId !== event.galleryId || current.revision !== event.revision || (event.eventType === "deleted" ? !current.deleted : !media || current.deleted || media.storageStatus !== "READY");
    const delivery = stale ? null : publishPhotoIndexingEvent(event);
    await db.mediaLifecycleEvent.update({ where: { id: eventId }, data: { status: stale ? "SUPERSEDED" : delivery?.disabled ? "DISABLED" : event.eventType === "deleted" ? "DELETED" : "COMPLETED", processedAt: now, leaseUntil: null } });
    return { status: stale ? "superseded" : "disabled" };
  } catch (error) {
    await db.mediaLifecycleEvent.update({ where: { id: eventId }, data: { status: "RETRY", leaseUntil: null, availableAt: new Date(now.getTime() + Math.min(3600000, 1000 * 2 ** Math.min(event.attempts, 10))), lastError: error?.code || "processing_failed" } });
    return { status: "retry" };
  }
}
