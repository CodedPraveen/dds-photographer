import "server-only";

import { createHash } from "node:crypto";

import { Pool } from "pg";

export const MAX_LOCAL_MEDIA_SIZE = 15 * 1024 * 1024;

function getPool() {
  if (globalThis.__ddsLocalMediaPool) return globalThis.__ddsLocalMediaPool;
  const connectionString = process.env.LOCAL_MEDIA_DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "LOCAL_MEDIA_DATABASE_URL is required for local gallery storage.",
    );
  }
  globalThis.__ddsLocalMediaPool = new Pool({
    connectionString,
    max: 4,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 10_000,
  });
  return globalThis.__ddsLocalMediaPool;
}

function validateKey(key) {
  if (
    typeof key !== "string" ||
    key.length > 1024 ||
    key.startsWith("/") ||
    key.split("/").some((part) => !part || part === "." || part === "..")
  ) {
    throw new TypeError("Invalid local media object key.");
  }
}

function createNotFoundError(key) {
  const error = new Error(`Local media object not found: ${key}`);
  error.status = 404;
  return error;
}

export function createLocalPostgresStorage({ pool } = {}) {
  const query = (...args) => (pool || getPool()).query(...args);

  return {
    async uploadFile({ key, body, contentType, galleryId, mediaId }) {
      validateKey(key);
      if (
        !Buffer.isBuffer(body) ||
        body.length < 1 ||
        body.length > MAX_LOCAL_MEDIA_SIZE
      ) {
        throw new RangeError("Image must be between 1 byte and 15 MB.");
      }
      if (!contentType || typeof contentType !== "string") {
        throw new TypeError("A verified image content type is required.");
      }
      if (!galleryId || !mediaId) {
        throw new TypeError(
          "Gallery and media IDs are required for local storage.",
        );
      }

      const sha256 = createHash("sha256").update(body).digest("hex");
      const result = await query(
        `INSERT INTO gallery_media_objects
          (object_key, gallery_id, media_id, content_type, size_bytes, sha256, content)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (object_key) DO UPDATE SET object_key = EXCLUDED.object_key
         WHERE gallery_media_objects.sha256 = EXCLUDED.sha256
           AND gallery_media_objects.size_bytes = EXCLUDED.size_bytes
           AND gallery_media_objects.content_type = EXCLUDED.content_type
           AND gallery_media_objects.gallery_id = EXCLUDED.gallery_id
           AND gallery_media_objects.media_id = EXCLUDED.media_id
         RETURNING object_key`,
        [key, galleryId, mediaId, contentType, body.length, sha256, body],
      );
      if (result.rowCount !== 1) {
        const error = new Error(
          "Object key already contains different image data.",
        );
        error.status = 409;
        throw error;
      }
      return {
        key,
        provider: "LOCAL_POSTGRES",
        sha256,
        sizeBytes: body.length,
      };
    },

    async downloadFile(key) {
      validateKey(key);
      const result = await query(
        "SELECT content, size_bytes FROM gallery_media_objects WHERE object_key = $1",
        [key],
      );
      const row = result.rows[0];
      if (!row) throw createNotFoundError(key);
      if (row.size_bytes < 1 || row.size_bytes > MAX_LOCAL_MEDIA_SIZE) {
        throw new RangeError(
          "Stored image exceeds the local media response limit.",
        );
      }
      return row.content;
    },

    async objectExists(key) {
      validateKey(key);
      const result = await query(
        "SELECT 1 FROM gallery_media_objects WHERE object_key = $1",
        [key],
      );
      return result.rowCount === 1;
    },

    async getMetadata(key) {
      validateKey(key);
      const result = await query(
        `SELECT object_key, content_type, size_bytes, sha256
         FROM gallery_media_objects WHERE object_key = $1`,
        [key],
      );
      const row = result.rows[0];
      if (!row) throw createNotFoundError(key);
      return {
        key: row.object_key,
        contentType: row.content_type,
        sizeBytes: row.size_bytes,
        sha256: row.sha256.trim(),
      };
    },

    async deleteFile(key) {
      validateKey(key);
      await query("DELETE FROM gallery_media_objects WHERE object_key = $1", [
        key,
      ]);
    },
  };
}

const storage = createLocalPostgresStorage();

export const uploadFile = (options) => storage.uploadFile(options);
export const downloadFile = (key) => storage.downloadFile(key);
export const objectExists = (key) => storage.objectExists(key);
export const getMetadata = (key) => storage.getMetadata(key);
export const deleteFile = (key) => storage.deleteFile(key);

export async function closeLocalPostgresStorage() {
  if (!globalThis.__ddsLocalMediaPool) return;
  const pool = globalThis.__ddsLocalMediaPool;
  globalThis.__ddsLocalMediaPool = undefined;
  await pool.end();
}
