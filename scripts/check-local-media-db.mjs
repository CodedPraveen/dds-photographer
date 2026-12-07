import "dotenv/config";

import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";

import { Pool } from "pg";

import { createLocalPostgresStorage } from "../src/lib/storage/providers/local-postgres.js";

const connectionString = process.env.LOCAL_MEDIA_DATABASE_URL;
if (!connectionString) {
  throw new Error(
    "LOCAL_MEDIA_DATABASE_URL is required; no connection value was printed.",
  );
}

const pool = new Pool({
  connectionString,
  max: 1,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 1000,
});
const storage = createLocalPostgresStorage({ pool });
const mediaId = randomUUID();
const key = `__tests__/local-media-connection/${mediaId}`;
const body = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYqkAAAAASUVORK5CYII=",
  "base64",
);

try {
  const connection = await pool.query(
    "SELECT current_database() AS database, inet_server_port() AS port, version() AS version",
  );
  const info = connection.rows[0];
  assert.equal(
    info.database,
    "photographer_media_dev",
    "Refusing to test a different database.",
  );
  assert.equal(
    Number(info.port),
    5432,
    "Refusing to test a different PostgreSQL port.",
  );

  const uploaded = await storage.uploadFile({
    key,
    body,
    contentType: "image/png",
    galleryId: "local-storage-integration-test",
    mediaId,
  });
  assert.equal(
    uploaded.sha256,
    createHash("sha256").update(body).digest("hex"),
  );
  assert.equal(await storage.objectExists(key), true);
  assert.deepEqual(await storage.downloadFile(key), body);
  const metadata = await storage.getMetadata(key);
  assert.equal(metadata.sizeBytes, body.length);
  assert.equal(metadata.sha256, uploaded.sha256);

  await storage.deleteFile(key);
  await storage.deleteFile(key);
  assert.equal(await storage.objectExists(key), false);

  console.log(
    `Local media PostgreSQL checks passed: database=${info.database}, port=${info.port}; upload, checksum, download, existence, and idempotent deletion verified.`,
  );
} finally {
  await storage.deleteFile(key).catch(() => undefined);
  await pool.end();
}
