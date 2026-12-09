CREATE TABLE "WatermarkAsset" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "storageKey" TEXT NOT NULL UNIQUE,
  "storageProvider" "StorageProvider" NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sha256" TEXT NOT NULL,
  "width" INTEGER NOT NULL,
  "height" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "StudioSettings" (
  "id" INTEGER NOT NULL PRIMARY KEY DEFAULT 1,
  "displayName" TEXT NOT NULL DEFAULT 'DDS Photographer',
  "contactText" TEXT,
  "logoObjectKey" TEXT,
  "logoStorageProvider" "StorageProvider",
  "logoMimeType" TEXT,
  "currentWatermarkId" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StudioSettings_currentWatermarkId_fkey" FOREIGN KEY ("currentWatermarkId") REFERENCES "WatermarkAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

ALTER TABLE "Gallery" ADD COLUMN "watermarkAssetId" TEXT;
CREATE INDEX "Gallery_watermarkAssetId_idx" ON "Gallery"("watermarkAssetId");
ALTER TABLE "Gallery" ADD CONSTRAINT "Gallery_watermarkAssetId_fkey" FOREIGN KEY ("watermarkAssetId") REFERENCES "WatermarkAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
