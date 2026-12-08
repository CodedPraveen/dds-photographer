CREATE TABLE "DevelopmentMediaMapping" (
  "id" TEXT NOT NULL,
  "galleryId" TEXT NOT NULL,
  "pythonGalleryId" TEXT NOT NULL,
  "mediaId" TEXT NOT NULL,
  "pythonMediaId" TEXT NOT NULL,
  "mediaRevision" INTEGER NOT NULL,
  "indexingStatus" TEXT NOT NULL DEFAULT 'PENDING',
  "pythonJobId" TEXT,
  "lastError" TEXT,
  "modelId" TEXT,
  "modelVersion" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DevelopmentMediaMapping_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DevelopmentMediaMapping_galleryId_mediaId_key" ON "DevelopmentMediaMapping"("galleryId", "mediaId");
CREATE UNIQUE INDEX "DevelopmentMediaMapping_pythonGalleryId_pythonMediaId_key" ON "DevelopmentMediaMapping"("pythonGalleryId", "pythonMediaId");
CREATE INDEX "DevelopmentMediaMapping_galleryId_indexingStatus_idx" ON "DevelopmentMediaMapping"("galleryId", "indexingStatus");
CREATE INDEX "DevelopmentMediaMapping_mediaId_mediaRevision_idx" ON "DevelopmentMediaMapping"("mediaId", "mediaRevision");
