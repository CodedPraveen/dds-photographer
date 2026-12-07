-- Prepared only. Do not apply to Supabase until separately approved.
ALTER TYPE "StorageProvider" ADD VALUE IF NOT EXISTS 'LOCAL_POSTGRES';

CREATE TYPE "GalleryMediaStorageStatus" AS ENUM (
  'PENDING',
  'READY',
  'FAILED',
  'DELETING'
);

ALTER TABLE "GalleryMedia"
  ADD COLUMN "storageStatus" "GalleryMediaStorageStatus" NOT NULL DEFAULT 'READY';

ALTER TABLE "MediaTrash"
  ADD COLUMN "cleanupLeaseToken" TEXT,
  ADD COLUMN "cleanupLeaseUntil" TIMESTAMP(3);

CREATE INDEX "MediaTrash_status_cleanupLeaseUntil_idx"
  ON "MediaTrash"("status", "cleanupLeaseUntil");

-- Align the database with schema.prisma and make parent deletion explicit.
ALTER TABLE "MediaVersion"
  DROP CONSTRAINT IF EXISTS "MediaVersion_mediaId_fkey";

ALTER TABLE "MediaVersion"
  ADD CONSTRAINT "MediaVersion_mediaId_fkey"
  FOREIGN KEY ("mediaId") REFERENCES "GalleryMedia"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
