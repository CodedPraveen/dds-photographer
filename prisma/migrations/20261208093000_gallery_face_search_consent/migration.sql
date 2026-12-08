CREATE TABLE "GalleryFaceSearchConsent" (
  "id" TEXT NOT NULL,
  "galleryId" TEXT NOT NULL,
  "visitorId" TEXT NOT NULL,
  "participantId" TEXT NOT NULL,
  "developmentConsentId" TEXT NOT NULL,
  "noticeVersion" TEXT NOT NULL,
  "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "withdrawnAt" TIMESTAMP(3),
  "active" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "GalleryFaceSearchConsent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "GalleryFaceSearchConsent_galleryId_visitorId_active_idx" ON "GalleryFaceSearchConsent"("galleryId", "visitorId", "active");
CREATE UNIQUE INDEX "GalleryFaceSearchConsent_galleryId_visitorId_developmentConsentId_key" ON "GalleryFaceSearchConsent"("galleryId", "visitorId", "developmentConsentId");
