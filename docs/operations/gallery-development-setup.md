# Gallery development storage setup

**Status:** Development/manual testing only. This is not production storage
approval.

## Storage boundary

- **Development and manual testing:** Supabase Free Plan Storage stores gallery
  image objects in a private bucket. The Free Plan remains subject to the
  limits published by Supabase; check the project dashboard before a test batch.
- **Application database:** the existing application database remains the source
  for `Gallery`, `GalleryMedia`, image metadata, provider, and object path. Do
  not move the database to Supabase as part of this storage setup.
- **Production:** provider, plan, security configuration, retention, backups,
  and migration from development storage remain separate decisions. Cloudflare
  R2 remains a previously selected production target, not a development
  requirement or production approval.
- **Privacy:** keep the bucket private. Do not store face embeddings or biometric
  data in Supabase Storage. Face search remains disabled; use synthetic or
  specifically authorized test images only.

## Supabase project setup

1. Create or select a Supabase project for development/manual testing.
2. In Storage, create the bucket named by `SUPABASE_STORAGE_BUCKET` (the example
   value is `dds-gallery-development`). Leave public access disabled.
3. Copy the project URL and service-role key from the project's API settings.
   Keep the service-role key only in the local server environment. Never add it
   to browser code, a `NEXT_PUBLIC_` variable, source control, or client logs.
4. Copy `.env.example` to the local environment file and set:

   | Variable | Value |
   |---|---|
   | `SUPABASE_URL` | Supabase project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | Server-only service-role key |
   | `SUPABASE_STORAGE_BUCKET` | Existing private bucket name |
   | `STORAGE_PROVIDER` | `supabase` |
   | `FACE_SEARCH_ENABLED` | `false` |

5. Keep the existing `DATABASE_URL` pointed at the application's configured
   database. Supabase Storage does not replace or migrate it.
6. Start the application with its existing local database and admin setup. No
   new authentication or gallery-entry flow is introduced by this setup.

The application does not create the bucket. Missing configuration, a missing
bucket, or unavailable storage causes upload/retrieval to fail; fix the project
configuration and retry. Do not make the bucket public to work around an error.

## Implemented development workflow

1. An authenticated admin creates a gallery using the existing admin gallery
   page.
2. The admin selects one or more images. The current upload route accepts
   JPEG, PNG, WebP, AVIF, or GIF, validates the actual image signature, and
   enforces the current 15 MB per-file limit on the server.
3. Next.js creates a unique object path under `galleries/{galleryId}/`, uploads
   the bytes server-side through the Supabase adapter, then stores the returned
   provider/path and image metadata in `GalleryMedia` in the existing database.
   If the database write fails after upload, the route attempts to remove the
   newly uploaded object. The service-role key is only read by server-only
   storage code.
4. The existing `/gallery/[token]` flow validates the signed gallery token and
   current gallery access cookie. The media route resolves the media row inside
   that gallery and downloads the object server-side; it does not return a
   public bucket URL or expose the service-role key. Existing gallery-entry,
   cover-image, and visitor-cookie rules remain unchanged.
5. The admin gallery page shows admin-only previews and can delete an image.
   The delete endpoint verifies the admin session, request origin, and that the
   image belongs to the requested gallery. Storage deletion happens before the
   database row is removed. If storage deletion fails, the row remains so the
   admin can retry. If a database failure happens after the object was removed,
   retrying the delete operation can reconcile the remaining row.

The larger Phase 6 direct-upload, resumable batch, derivative/worker, Trash,
and production delivery designs remain distinct from this basic development
workflow.

## Manual test checklist

Use synthetic or specifically authorized test images. Do not use real customer
photographs or biometric data without separate authorization.

1. Create a gallery in the admin panel and confirm it appears in the gallery
   list.
2. Upload multiple valid images below 15 MB. Confirm success appears and each
   image appears in the admin image list.
3. Refresh the admin page. Confirm the images and previews still load from
   Storage and their gallery records remain present.
4. Open the gallery's existing link in a private browser session. Confirm the
   existing entry form appears, complete it as a test visitor, then confirm the
   gallery images display.
5. Upload another image to the same gallery, refresh, and confirm it is present.
6. Delete one image from the admin panel. Confirm it disappears after refresh
   and the corresponding object is absent in the private bucket.
7. Try a text file renamed with an image extension, a corrupt image, an
   unsupported file type, and an image larger than 15 MB. Confirm each is
   rejected and no media row/object is accepted.
8. Temporarily use an invalid bucket/configuration in a local test environment
   or disconnect storage. Confirm uploads fail with a recoverable message and
   the bucket remains private; restore valid settings afterward.
9. In a private browser session, try to open a non-cover image endpoint without
   completing the existing gallery-entry flow. Confirm it returns not found.
   Also try another gallery's media ID with the first gallery token; it must not
   return the other gallery's image.
10. Confirm the browser network/source never contains the service-role key and
    the gallery page uses the application's private media endpoint rather than
    a public Supabase object URL.

Record actual Supabase configuration and test outcomes locally; do not put
secrets or private object paths in screenshots, issues, or logs.
