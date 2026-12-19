ALTER TABLE "Gallery" ADD COLUMN "createdByAdminId" TEXT;
CREATE INDEX "Gallery_createdByAdminId_idx" ON "Gallery"("createdByAdminId");
ALTER TABLE "Gallery" ADD CONSTRAINT "Gallery_createdByAdminId_fkey" FOREIGN KEY ("createdByAdminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;
