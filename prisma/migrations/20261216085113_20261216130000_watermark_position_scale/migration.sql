-- AlterTable
ALTER TABLE "GalleryFaceSearchConsent" ALTER COLUMN "authorizationRef" DROP DEFAULT;

-- RenameIndex
ALTER INDEX "EvaluationResult_jobId_mediaId_mediaRevision_modelId_modelVersi" RENAME TO "EvaluationResult_jobId_mediaId_mediaRevision_modelId_modelV_key";

-- RenameIndex
ALTER INDEX "GalleryFaceSearchConsent_galleryId_visitorId_developmentConsent" RENAME TO "GalleryFaceSearchConsent_galleryId_visitorId_developmentCon_key";
