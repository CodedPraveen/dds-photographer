import { randomUUID } from "node:crypto";

import { isDevelopmentFaceSearchGallery } from "../../private-gallery/server/development-face-eligibility.mjs";
import { recordMediaDeleted } from "./media-lifecycle.js";

const LEASE_DURATION_MS = 60_000;

async function synchronizeDevelopmentDeletion({ prisma, galleryId, mediaId }) {
  if (!prisma.gallery?.findUnique) return "disabled";
  const gallery = await prisma.gallery.findUnique({
    where: { id: galleryId },
    select: { accessMode: true },
  });
  if (!isDevelopmentFaceSearchGallery({ id: galleryId, ...gallery })) return "disabled";
  try {
    const mapping = await prisma.developmentMediaMapping.findUnique({
      where: { galleryId_mediaId: { galleryId, mediaId } },
    });
    if (!mapping) return "disabled";
    const { deleteDevelopmentMedia } = await import("../../private-gallery/server/face-search-client.mjs");
    await deleteDevelopmentMedia({ galleryId: mapping.pythonGalleryId, mediaId: mapping.pythonMediaId });
    await prisma.developmentMediaMapping.update({
      where: { id: mapping.id },
      data: { indexingStatus: "DELETED", lastError: null },
    });
    return "deleted";
  } catch (error) {
    try {
      await prisma.developmentMediaMapping.updateMany({
        where: { galleryId, mediaId },
        data: { indexingStatus: "DELETION_PENDING", lastError: error.message || "face search deletion pending" },
      });
    } catch {
      // The application deletion remains fenced by its own lifecycle/outbox.
    }
    return "pending";
  }
}

function objectKeys(media) {
  return [
    media.storageKey,
    ...media.versions.flatMap((version) => [
      version.originalObjectKey,
      ...version.derivatives.map((derivative) => derivative.objectKey),
    ]),
  ].filter(
    (key, index, keys) =>
      typeof key === "string" && keys.indexOf(key) === index,
  );
}

export async function deleteGalleryMedia({
  prisma,
  adminId,
  galleryId,
  mediaId,
  deleteObject,
  now = new Date(),
  leaseToken = randomUUID(),
}) {
  const claim = await prisma.$transaction(async (tx) => {
    const media = await tx.galleryMedia.findFirst({
      where: { id: mediaId, galleryId },
      include: {
        trash: true,
        versions: { include: { derivatives: true } },
      },
    });

    if (!media) {
      const completed = await tx.adminAuditEvent.findFirst({
        where: {
          targetId: mediaId,
          action: "gallery.media.delete",
        },
        select: { id: true },
      });
      return completed
        ? { status: "complete", idempotent: true }
        : { status: "not-found" };
    }

    if (media.trash) {
      const claimed = await tx.mediaTrash.updateMany({
        where: {
          mediaId,
          status: { in: ["ACTIVE", "RESTORED", "DELETING", "CLEANUP_FAILED"] },
          OR: [
            { cleanupLeaseUntil: null },
            { cleanupLeaseUntil: { lte: now } },
          ],
        },
        data: {
          status: "DELETING",
          cleanupLeaseToken: leaseToken,
          cleanupLeaseUntil: new Date(now.getTime() + LEASE_DURATION_MS),
          cleanupAttempts: { increment: 1 },
          cleanupLastAttemptAt: now,
          cleanupLastError: null,
        },
      });
      if (claimed.count !== 1) return { status: "busy" };
    } else {
      await tx.mediaTrash.create({
        data: {
          mediaId,
          status: "DELETING",
          retentionUntil: now,
          cleanupAttempts: 1,
          cleanupLastAttemptAt: now,
          cleanupLeaseToken: leaseToken,
          cleanupLeaseUntil: new Date(now.getTime() + LEASE_DURATION_MS),
        },
      });
    }

    await tx.galleryMedia.update({
      where: { id: mediaId },
      data: { storageStatus: "DELETING" },
    });
    await recordMediaDeleted(tx, galleryId, mediaId);

    await tx.processingJob.updateMany({
      where: {
        mediaVersion: { mediaId },
        status: { in: ["QUEUED", "PROCESSING"] },
      },
      data: {
        status: "FAILED",
        errorDetails: "Cancelled because media deletion began.",
        completedAt: now,
      },
    });

    await tx.adminAuditEvent.create({
      data: {
        adminId,
        action: "gallery.media.delete.started",
        targetId: mediaId,
        metadata: { galleryId, objectCount: objectKeys(media).length },
      },
    });

    return {
      status: "claimed",
      media,
      keys: objectKeys(media),
      leaseToken,
    };
  });

  if (claim.status !== "claimed") return claim;

  const faceSearchSync = await synchronizeDevelopmentDeletion({ prisma, galleryId, mediaId });
  if (faceSearchSync === "pending") {
    return { status: "failed", faceSearchSync: "pending" };
  }

  try {
    for (const key of claim.keys) {
      await deleteObject(key, claim.media.storageProvider);
    }
  } catch (error) {
    const failureCode =
      typeof error?.code === "string"
        ? error.code.slice(0, 40)
        : typeof error?.name === "string"
          ? error.name.slice(0, 40)
          : "unknown";

    await prisma.$transaction(async (tx) => {
      const updated = await tx.mediaTrash.updateMany({
        where: { mediaId, cleanupLeaseToken: leaseToken },
        data: {
          status: "CLEANUP_FAILED",
          cleanupLeaseToken: null,
          cleanupLeaseUntil: null,
          cleanupLastError: `Storage cleanup failed (${failureCode}).`,
        },
      });
      if (updated.count === 1) {
        await tx.adminAuditEvent.create({
          data: {
            adminId,
            action: "gallery.media.delete.failed",
            targetId: mediaId,
            metadata: { galleryId, failureCode },
          },
        });
      }
    });
    return { status: "failed" };
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const ownership = await tx.mediaTrash.findFirst({
        where: { mediaId, cleanupLeaseToken: leaseToken },
        select: { id: true },
      });
      if (!ownership) return { status: "busy" };

      await tx.mediaVersion.deleteMany({ where: { mediaId } });
      await tx.mediaTrash.delete({ where: { mediaId } });
      await tx.galleryMedia.delete({ where: { id: mediaId } });

      if (claim.media.isCover) {
        const nextCover = await tx.galleryMedia.findFirst({
          where: { galleryId, storageStatus: "READY", trash: null },
          orderBy: { sortOrder: "asc" },
          select: { id: true },
        });
        if (nextCover) {
          await tx.galleryMedia.update({
            where: { id: nextCover.id },
            data: { isCover: true },
          });
        }
      }

      await tx.adminAuditEvent.create({
        data: {
          adminId,
          action: "gallery.media.delete",
          targetId: mediaId,
          metadata: { galleryId, deletedObjectCount: claim.keys.length },
        },
      });

    return { status: "complete", idempotent: false, faceSearchSync };
    });
  } catch {
    await prisma.mediaTrash.updateMany({
      where: { mediaId, cleanupLeaseToken: leaseToken },
      data: {
        status: "CLEANUP_FAILED",
        cleanupLeaseToken: null,
        cleanupLeaseUntil: null,
        cleanupLastError: "Metadata finalization failed after storage cleanup.",
      },
    });
    return { status: "failed" };
  }
}
