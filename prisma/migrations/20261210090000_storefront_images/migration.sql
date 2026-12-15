CREATE TYPE "StorefrontSection" AS ENUM ('HERO', 'ABOUT', 'PORTFOLIO', 'SERVICE');

CREATE TABLE "StorefrontImage" (
    "id" TEXT NOT NULL,
    "section" "StorefrontSection" NOT NULL,
    "slotKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "altText" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "storageProvider" "StorageProvider" NOT NULL,
    "mimeType" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StorefrontImage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StorefrontImage_section_slotKey_key" ON "StorefrontImage"("section", "slotKey");
CREATE INDEX "StorefrontImage_section_sortOrder_idx" ON "StorefrontImage"("section", "sortOrder");
