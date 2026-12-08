CREATE TABLE "EvaluationResult" (
  "id" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "galleryId" TEXT NOT NULL,
  "mediaId" TEXT NOT NULL,
  "mediaRevision" INTEGER NOT NULL,
  "modelId" TEXT NOT NULL,
  "modelVersion" TEXT NOT NULL,
  "score" DOUBLE PRECISION NOT NULL,
  "provenance" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EvaluationResult_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EvaluationResult_jobId_mediaId_mediaRevision_modelId_modelVersion_key"
  ON "EvaluationResult"("jobId", "mediaId", "mediaRevision", "modelId", "modelVersion");
CREATE INDEX "EvaluationResult_galleryId_mediaId_mediaRevision_idx"
  ON "EvaluationResult"("galleryId", "mediaId", "mediaRevision");
