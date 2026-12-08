CREATE TYPE "public"."GalleryAccessMode" AS ENUM (
  'FULL_ACCESS',
  'FACE_SEARCH',
  'PHOTO_SELECTION',
  'VIP_FACE_SEARCH'
);

ALTER TABLE "Gallery"
DROP CONSTRAINT "Gallery_accessMode_check";

ALTER TABLE "Gallery"
ALTER COLUMN "accessMode" DROP DEFAULT;

ALTER TABLE "Gallery"
ALTER COLUMN "accessMode"
TYPE "public"."GalleryAccessMode"
USING ("accessMode"::text::"public"."GalleryAccessMode");

ALTER TABLE "Gallery"
ALTER COLUMN "accessMode"
SET DEFAULT 'FULL_ACCESS'::"public"."GalleryAccessMode";
