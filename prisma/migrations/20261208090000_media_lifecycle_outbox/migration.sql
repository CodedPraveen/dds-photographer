CREATE TABLE "MediaLifecycle" (
  "mediaId" TEXT NOT NULL PRIMARY KEY,
  "galleryId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "deleted" BOOLEAN NOT NULL DEFAULT false,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "MediaLifecycle_galleryId_mediaId_idx" ON "MediaLifecycle"("galleryId", "mediaId");
CREATE TABLE "MediaLifecycleEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "galleryId" TEXT NOT NULL,
  "mediaId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "eventType" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leaseUntil" TIMESTAMP(3),
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "MediaLifecycleEvent_idempotencyKey_key" ON "MediaLifecycleEvent"("idempotencyKey");
CREATE UNIQUE INDEX "MediaLifecycleEvent_mediaId_revision_key" ON "MediaLifecycleEvent"("mediaId", "revision");
CREATE INDEX "MediaLifecycleEvent_status_availableAt_idx" ON "MediaLifecycleEvent"("status", "availableAt");
CREATE INDEX "MediaLifecycleEvent_galleryId_mediaId_idx" ON "MediaLifecycleEvent"("galleryId", "mediaId");
INSERT INTO "MediaLifecycle" ("mediaId", "galleryId", "revision", "updatedAt")
SELECT "id", "galleryId", 1, CURRENT_TIMESTAMP FROM "GalleryMedia";
