import assert from "node:assert/strict";
import test from "node:test";

import { deleteGalleryMedia } from "./delete-gallery-media.js";

function makePrisma() {
  const state = {
    media: {
      id: "media-1",
      galleryId: "gallery-1",
      storageKey: "galleries/gallery-1/media-1",
      storageProvider: "LOCAL_POSTGRES",
      storageStatus: "READY",
      isCover: false,
      versions: [
        {
          id: "version-1",
          originalObjectKey: "galleries/gallery-1/media-1/original",
          derivatives: [
            { objectKey: "galleries/gallery-1/media-1/thumb" },
            { objectKey: "galleries/gallery-1/media-1/original" },
          ],
        },
      ],
      trash: null,
    },
    trash: null,
    audit: [],
    deletedVersions: false,
    lifecycle: { mediaId: "media-1", galleryId: "gallery-1", revision: 1, deleted: false },
    events: [],
  };

  const tx = {
    galleryMedia: {
      findFirst: async () => (state.media ? null : null),
      update: async ({ data }) => {
        Object.assign(state.media, data);
        return state.media;
      },
      delete: async () => {
        state.media = null;
      },
    },
    mediaTrash: {
      findFirst: async ({ where }) =>
        state.trash?.cleanupLeaseToken === where.cleanupLeaseToken
          ? { id: "trash-1" }
          : null,
      create: async ({ data }) => {
        state.trash = { ...data };
        return state.trash;
      },
      updateMany: async ({ where, data }) => {
        if (!state.trash || state.trash.mediaId !== where.mediaId)
          return { count: 0 };
        if (
          where.cleanupLeaseToken &&
          state.trash.cleanupLeaseToken !== where.cleanupLeaseToken
        )
          return { count: 0 };
        if (where.status && !where.status.in.includes(state.trash.status))
          return { count: 0 };
        if (
          where.OR &&
          state.trash.cleanupLeaseUntil &&
          state.trash.cleanupLeaseUntil > where.OR[1].cleanupLeaseUntil.lte
        ) {
          return { count: 0 };
        }
        if (data.cleanupAttempts?.increment)
          state.trash.cleanupAttempts += data.cleanupAttempts.increment;
        Object.assign(state.trash, data);
        return { count: 1 };
      },
      delete: async () => {
        state.trash = null;
      },
    },
    processingJob: { updateMany: async () => ({ count: 0 }) },
    mediaLifecycle: {
      findUnique: async () => state.lifecycle,
      update: async ({ data }) => {
        state.lifecycle = { ...state.lifecycle, revision: state.lifecycle.revision + data.revision.increment, deleted: data.deleted };
        return state.lifecycle;
      },
    },
    mediaLifecycleEvent: { create: async ({ data }) => { state.events.push(data); return data; } },
    mediaVersion: {
      deleteMany: async () => {
        state.deletedVersions = true;
      },
    },
    adminAuditEvent: {
      findFirst: async () =>
        state.audit.some((event) => event.action === "gallery.media.delete")
          ? { id: "audit-delete" }
          : null,
      create: async ({ data }) => {
        state.audit.push(data);
      },
    },
  };

  tx.galleryMedia.findFirst = async ({ where }) =>
    state.media?.id === where.id && state.media?.galleryId === where.galleryId
      ? {
          ...state.media,
          trash: state.trash,
          versions: state.media.versions,
        }
      : null;

  const prisma = {
    ...tx,
    $transaction: async (operation) => operation(tx),
  };
  return { prisma, state };
}

test("deletion retries every versioned object after partial failure", async () => {
  const { prisma, state } = makePrisma();
  const firstAttempt = [];
  const failed = await deleteGalleryMedia({
    prisma,
    adminId: "admin-1",
    galleryId: "gallery-1",
    mediaId: "media-1",
    leaseToken: "lease-1",
    now: new Date("2026-12-07T00:00:00Z"),
    deleteObject: async (key) => {
      firstAttempt.push(key);
      if (key.endsWith("/original"))
        throw Object.assign(new Error("offline"), { code: "ECONNRESET" });
    },
  });

  assert.equal(failed.status, "failed");
  assert.deepEqual(firstAttempt, [
    "galleries/gallery-1/media-1",
    "galleries/gallery-1/media-1/original",
  ]);
  assert.equal(state.media.storageStatus, "DELETING");
  assert.equal(state.trash.status, "CLEANUP_FAILED");
  assert.equal(state.deletedVersions, false);
  assert.equal(state.lifecycle.revision, 2);
  assert.equal(state.lifecycle.deleted, true);
  assert.equal(state.events.length, 1);

  const retried = [];
  const completed = await deleteGalleryMedia({
    prisma,
    adminId: "admin-1",
    galleryId: "gallery-1",
    mediaId: "media-1",
    leaseToken: "lease-2",
    now: new Date("2026-12-07T00:01:00Z"),
    deleteObject: async (key) => retried.push(key),
  });

  assert.equal(completed.status, "complete");
  assert.deepEqual(retried, [
    "galleries/gallery-1/media-1",
    "galleries/gallery-1/media-1/original",
    "galleries/gallery-1/media-1/thumb",
  ]);
  assert.equal(state.media, null);
  assert.equal(state.trash, null);
  assert.equal(state.deletedVersions, true);
  assert.equal(state.events.length, 1);

  const idempotent = await deleteGalleryMedia({
    prisma,
    adminId: "admin-1",
    galleryId: "gallery-1",
    mediaId: "media-1",
    deleteObject: async () => assert.fail("no objects remain to clean"),
  });
  assert.deepEqual(idempotent, { status: "complete", idempotent: true });
});

test("concurrent deletion requests are serialized by the cleanup lease", async () => {
  const { prisma, state } = makePrisma();
  let releaseFirstDelete;
  const firstDeleteBlocked = new Promise((resolve) => {
    releaseFirstDelete = resolve;
  });
  let notifyDeleteStarted;
  const deleteStarted = new Promise((resolve) => {
    notifyDeleteStarted = resolve;
  });

  const firstRequest = deleteGalleryMedia({
    prisma,
    adminId: "admin-1",
    galleryId: "gallery-1",
    mediaId: "media-1",
    leaseToken: "lease-first",
    now: new Date("2026-12-07T00:00:00Z"),
    deleteObject: async () => {
      notifyDeleteStarted();
      await firstDeleteBlocked;
    },
  });
  await deleteStarted;

  const concurrentRequest = await deleteGalleryMedia({
    prisma,
    adminId: "admin-1",
    galleryId: "gallery-1",
    mediaId: "media-1",
    leaseToken: "lease-second",
    now: new Date("2026-12-07T00:00:01Z"),
    deleteObject: async () =>
      assert.fail("concurrent request must not delete objects"),
  });
  assert.equal(concurrentRequest.status, "busy");

  releaseFirstDelete();
  assert.equal((await firstRequest).status, "complete");
  assert.equal(state.media, null);
  assert.equal(state.events.length, 1);
});
