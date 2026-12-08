import assert from "node:assert/strict";
import test from "node:test";

import { processMediaLifecycleEvent, recordMediaDeleted,recordMediaReplaced } from "../src/features/admin/server/media-lifecycle.js";

function fixture() {
  const lifecycle = { mediaId: "m", galleryId: "g", revision: 1, deleted: false };
  const events = [];
  const tx = {
    mediaLifecycle: {
      findUnique: async () => lifecycle,
      update: async ({ data }) => { lifecycle.revision += data.revision.increment; if (data.deleted) lifecycle.deleted = true; return { ...lifecycle }; },
    },
    mediaLifecycleEvent: { create: async ({ data }) => { events.push(data); return data; } },
  };
  return { tx, lifecycle, events };
}

test("replacement advances revision, deletion invalidates it, and duplicate deletion is inert", async () => {
  const f = fixture();
  await assert.rejects(recordMediaReplaced(f.tx, "other", "m"), /unavailable/);
  await recordMediaReplaced(f.tx, "g", "m");
  await recordMediaDeleted(f.tx, "g", "m");
  assert.equal(await recordMediaDeleted(f.tx, "g", "m"), null);
  await assert.rejects(recordMediaReplaced(f.tx, "g", "m"), /unavailable/);
  assert.deepEqual(f.events.map((e) => [e.eventType, e.revision]), [["replaced", 2], ["deleted", 3]]);
});

test("processor rejects delayed and cross-gallery events, retries errors, and accepts recovered claims", async () => {
  const f = fixture();
  let event = { id: "e", galleryId: "other", mediaId: "m", revision: 1, eventType: "created", attempts: 0, status: "PENDING" };
  let fail = false;
  const db = {
    mediaLifecycle: { findUnique: async () => { if (fail) throw new Error("offline"); return f.lifecycle; } },
    galleryMedia: { findFirst: async () => ({ id: "m", storageStatus: "READY" }) },
    mediaLifecycleEvent: {
      findUnique: async () => event,
      updateMany: async ({ where, data }) => {
        if (!["PENDING", "RETRY", "PROCESSING"].includes(event.status)) return { count: 0 };
        if (event.status === "RETRY" && event.availableAt > where.OR[0].availableAt.lte) return { count: 0 };
        event = { ...event, status: data.status, attempts: event.attempts + 1 }; return { count: 1 };
      },
      update: async ({ data }) => { event = { ...event, ...data }; return event; },
    },
  };
  assert.equal((await processMediaLifecycleEvent(db, "e")).status, "superseded");
  assert.equal((await processMediaLifecycleEvent(db, "e")).status, "not-claimed");
  event = { ...event, galleryId: "g", status: "PENDING", revision: 0 };
  assert.equal((await processMediaLifecycleEvent(db, "e")).status, "superseded");
  event = { ...event, status: "PENDING", revision: 1 };
  fail = true;
  assert.equal((await processMediaLifecycleEvent(db, "e")).status, "retry");
  fail = false;
  assert.equal((await processMediaLifecycleEvent(db, "e", new Date(event.availableAt.getTime() + 1))).status, "disabled");
});
