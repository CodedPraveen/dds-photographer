CREATE TYPE "AdminSetupSessionStatus" AS ENUM ('PASSWORD_PENDING', 'MFA_PENDING', 'COMPLETED', 'REVOKED', 'EXPIRED');

CREATE TABLE "AdminSetupSession" (
  "id" TEXT NOT NULL,
  "invitationId" TEXT NOT NULL,
  "adminId" TEXT,
  "tokenHash" TEXT NOT NULL,
  "status" "AdminSetupSessionStatus" NOT NULL DEFAULT 'PASSWORD_PENDING',
  "passwordHash" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AdminSetupSession_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AdminSetupSession_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "AdminInvitation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AdminSetupSession_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "AdminSetupSession_invitationId_key" ON "AdminSetupSession"("invitationId");
CREATE UNIQUE INDEX "AdminSetupSession_adminId_key" ON "AdminSetupSession"("adminId");
CREATE UNIQUE INDEX "AdminSetupSession_tokenHash_key" ON "AdminSetupSession"("tokenHash");
CREATE INDEX "AdminSetupSession_expiresAt_status_idx" ON "AdminSetupSession"("expiresAt", "status");
