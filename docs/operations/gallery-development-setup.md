# Gallery development storage setup

**Status:** Development and manual testing only. This is not production storage
approval.

## Storage boundary

- Supabase PostgreSQL remains the main application database. It stores galleries,
  admin users, visitors, gallery/media metadata, versions, derivatives, jobs, and
  Trash records as applicable.
- A separate PostgreSQL 18 database on the Windows host stores development
  gallery image bytes in `BYTEA`. The existing database is
  `photographer_media_dev` on port `5432`. pgAdmin 4 manages the server; it is
  not the database server.
- The local binary table is separate from the Supabase Prisma schema. New
  development gallery uploads use the `LOCAL_POSTGRES` provider.
- Cloudflare R2 is reserved for a future production implementation and remains
  inactive here. This setup does not claim production readiness.
- Keep `FACE_SEARCH_ENABLED=false`. The separate `FACE_SEARCH_LOCAL_ENABLED`
  switch is for the development-only Python face-search service and the
  Next.js consent/search routes for explicitly authorized `dev-face-*` galleries
  only. Use synthetic or separately authorized test images only. Do not treat
  this integration as production face search.

## Local PostgreSQL schema

The database already exists. Do not create another database. In pgAdmin 4,
connect to `photographer_media_dev` and run
[`scripts/local-media-storage-v1.sql`](../../scripts/local-media-storage-v1.sql)
to create the object table and indexes. The script is scoped to the selected
database and must never be run against Supabase.

## Environment configuration

Keep the actual values in the local, ignored `.env` file. Never commit database
credentials or place them in browser-visible variables.

For Next.js running directly on Windows:

```dotenv
DATABASE_URL=<existing Supabase PostgreSQL URL>
DIRECT_URL=<existing Supabase PostgreSQL URL>
LOCAL_MEDIA_DATABASE_URL=postgresql://<local-user>:<local-password>@127.0.0.1:5432/photographer_media_dev
STORAGE_PROVIDER=local-postgres
FACE_SEARCH_ENABLED=false
FACE_SEARCH_LOCAL_ENABLED=true # development-only face-search flow, if configured
```

`DATABASE_URL` and `DIRECT_URL` remain pointed at Supabase. Prisma CLI
migrations must never use `LOCAL_MEDIA_DATABASE_URL`.

For Dockerized Next.js, use `host.docker.internal` in
`LOCAL_MEDIA_DATABASE_URL`. Windows PostgreSQL must accept connections from the
Docker host interface and Windows Firewall must allow the route. This path is
separate from the verified Windows-local `127.0.0.1` connection. The actual
development Next.js runtime currently runs directly on Windows.

The storage provider does not create the database or table. If local PostgreSQL
or its schema is unavailable, uploads return a retryable failure. The app does
not fall back to Supabase Storage or R2.

## Implemented development workflow

1. An authenticated admin selects photos in the existing gallery manager.
2. The browser sends each photo with a stable UUID. The server enforces the
   existing 15 MB size limit and validates JPEG, PNG, WebP, GIF, or AVIF
   signatures.
3. The server first creates a `PENDING` `GalleryMedia` row in Supabase. It then
   writes the bytes to the local BYTEA table under
   `galleries/{galleryId}/{mediaId}`, verifies the stored size and SHA-256, and
   commits the `READY` status with an audit event in a Supabase transaction.
   Retrying the same upload ID is idempotent. A failed step keeps metadata and
   valid bytes available for retry; it does not delete ambiguous data.
4. Gallery visitors see only `READY`, non-trashed records. Admin previews
   require the existing Admin session. Guest media retrieval preserves the
   signed gallery token and visitor authorization. Responses remain
   private/no-store and are limited to 15 MB.
5. Deletion authorizes the Admin and records a Trash intent before cleanup.
   The server collects the main key, every version original, and every
   derivative key. It marks the media `DELETING`, cancels queued/processing job
   records, and claims a cleanup lease. Object deletion is idempotent. Any
   failure preserves metadata and object keys for retry; metadata is removed
   only after all required objects are deleted. Audit events record the
   deletion lifecycle.

Supabase Storage remains in the code only to access objects on existing rows
whose `storageProvider` is `SUPABASE`. New development upload requests explicitly
select local PostgreSQL even if an older environment setting still selects
Supabase. R2 and the Phase 6 worker remain inactive.

## Windows-host verification

The isolated coding-agent runtime cannot connect to the Windows host's
`127.0.0.1`; this is not evidence of an application connectivity failure. After
running the schema file in pgAdmin, open a Windows PowerShell terminal at the
project root and run:

```powershell
node --conditions=react-server scripts/check-local-media-db.mjs
```

The command loads the existing `.env`, refuses to run unless it connects to
`photographer_media_dev` on port `5432`, inserts a small synthetic PNG payload,
checks upload/checksum/download/existence, then deletes that row twice and
confirms idempotency. It prints no connection string, password, or database
username. Expected result is one `Local media PostgreSQL checks passed` line.
If it fails, share the error type and code only, not the connection string.
