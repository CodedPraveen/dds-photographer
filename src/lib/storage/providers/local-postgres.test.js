import assert from "node:assert/strict";
import test from "node:test";

import {
  createLocalPostgresStorage,
  MAX_LOCAL_MEDIA_SIZE,
} from "./local-postgres.js";

function poolWith(query) {
  return { query };
}

test("local PostgreSQL storage inserts image bytes and records the checksum", async () => {
  let saved;
  const storage = createLocalPostgresStorage({
    pool: poolWith(async (sql, values) => {
      saved = { sql, values };
      return { rowCount: 1, rows: [{ object_key: values[0] }] };
    }),
  });
  const body = Buffer.from("synthetic image bytes");

  const result = await storage.uploadFile({
    key: "galleries/gallery-a/media-a",
    body,
    contentType: "image/jpeg",
    galleryId: "gallery-a",
    mediaId: "media-a",
  });

  assert.equal(result.provider, "LOCAL_POSTGRES");
  assert.equal(result.sizeBytes, body.length);
  assert.equal(saved.values[6], body);
  assert.match(saved.sql, /ON CONFLICT \(object_key\)/);
  assert.match(result.sha256, /^[a-f0-9]{64}$/);
});

test("local PostgreSQL storage rejects objects larger than 15 MB", async () => {
  const storage = createLocalPostgresStorage({
    pool: poolWith(async () => {
      throw new Error("query should not run");
    }),
  });

  await assert.rejects(
    storage.uploadFile({
      key: "galleries/gallery-a/media-a",
      body: Buffer.alloc(MAX_LOCAL_MEDIA_SIZE + 1),
      contentType: "image/jpeg",
      galleryId: "gallery-a",
      mediaId: "media-a",
    }),
    /15 MB/,
  );
});

test("repeated same-key upload is idempotent and conflicting bytes fail", async () => {
  let checksum;
  const storage = createLocalPostgresStorage({
    pool: poolWith(async (_sql, values) => {
      if (checksum && checksum !== values[5]) return { rowCount: 0, rows: [] };
      checksum = values[5];
      return { rowCount: 1, rows: [{ object_key: values[0] }] };
    }),
  });
  const options = {
    key: "galleries/gallery-a/media-a",
    contentType: "image/jpeg",
    galleryId: "gallery-a",
    mediaId: "media-a",
  };

  await storage.uploadFile({ ...options, body: Buffer.from("first") });
  await storage.uploadFile({ ...options, body: Buffer.from("first") });
  await assert.rejects(
    storage.uploadFile({ ...options, body: Buffer.from("second") }),
    { status: 409 },
  );
});

test("download, existence, metadata, and deletion use the stable key", async () => {
  const body = Buffer.from("image");
  const calls = [];
  const storage = createLocalPostgresStorage({
    pool: poolWith(async (sql, values) => {
      calls.push({ sql, values });
      if (sql.includes("SELECT content, size_bytes")) {
        return {
          rowCount: 1,
          rows: [{ content: body, size_bytes: body.length }],
        };
      }
      if (sql.includes("SELECT object_key, content_type")) {
        return {
          rowCount: 1,
          rows: [
            {
              object_key: values[0],
              content_type: "image/jpeg",
              size_bytes: 5,
              sha256: "a".repeat(64),
            },
          ],
        };
      }
      if (sql.includes("SELECT 1")) return { rowCount: 1, rows: [{}] };
      return { rowCount: 0, rows: [] };
    }),
  });

  assert.deepEqual(
    await storage.downloadFile("galleries/gallery-a/media-a"),
    body,
  );
  assert.equal(await storage.objectExists("galleries/gallery-a/media-a"), true);
  assert.equal(
    (await storage.getMetadata("galleries/gallery-a/media-a")).sizeBytes,
    5,
  );
  await storage.deleteFile("galleries/gallery-a/media-a");
  assert.equal(
    calls.at(-1).sql,
    "DELETE FROM gallery_media_objects WHERE object_key = $1",
  );
});
