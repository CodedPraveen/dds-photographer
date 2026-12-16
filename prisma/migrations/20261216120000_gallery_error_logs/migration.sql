CREATE TABLE "GalleryErrorLog" (
  "id" TEXT NOT NULL,
  "galleryId" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "route" TEXT,
  "status" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GalleryErrorLog_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GalleryErrorLog_galleryId_fkey"
    FOREIGN KEY ("galleryId") REFERENCES "Gallery"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "GalleryErrorLog_galleryId_createdAt_idx"
  ON "GalleryErrorLog"("galleryId", "createdAt");
