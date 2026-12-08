CREATE TABLE "EvaluationJob" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "galleryId" TEXT NOT NULL,
  "adminId" TEXT NOT NULL,
  "datasetId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'STAGED',
  "manifestSha256" TEXT NOT NULL,
  "manifestReference" TEXT NOT NULL,
  "resultReference" TEXT,
  "resultSha256" TEXT,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "failureCode" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3)
);
CREATE INDEX "EvaluationJob_galleryId_createdAt_idx" ON "EvaluationJob"("galleryId", "createdAt");
CREATE INDEX "EvaluationJob_status_createdAt_idx" ON "EvaluationJob"("status", "createdAt");
