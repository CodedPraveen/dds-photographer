# DDS Photographer — Current State

## Storefront image management — 2026-12-10

- **Implemented in source:** `/admin/storefront` manages four hero slots, the
  About portrait, 20 collection slots, and four named service visuals. The admin
  can upload, replace, remove, edit alt text, show or hide collection photos,
  and move uploaded collection photos up or down. The page shows upload progress,
  errors, and saved status.
- **Implemented in source:** Uploads validate JPG/PNG/WebP bytes and dimensions,
  strip metadata, and store WebP main and small derivatives. The public
  `/storefront-media/[id]` route resolves only `StorefrontImage` rows. The
  homepage loads those rows on the server and falls back per slot when an image
  is missing, inactive, or the database is unavailable.
- **Implemented in source:** Admin mutations require either a matching Origin
  header or the browser's `Sec-Fetch-Site: same-origin` signal; requests with
  neither are rejected.
- **Applied locally:** `20261210090000_storefront_images` was applied to the
  Docker Postgres database `dds_photographer` at `127.0.0.1:15432`. Shared
  database migration status is unverified. Placeholder copy remains unchanged.

## Gallery poster and watermark implementation — 2026-12-09

- **Implemented in source:** The authenticated admin gallery page can download or
  natively share a PNG poster containing a signed private gallery QR link, cover
  photo, title, and configured studio branding. The QR link retains the existing
  visitor-entry authorization flow. A cover photo and active gallery are required.
- **Implemented in source:** Admin settings can save studio branding and upload,
  preview, replace, or remove the current PNG/WebP watermark. Objects remain in
  private storage and previews use admin-only routes.
- **Implemented in source:** New galleries snapshot the current immutable
  watermark asset. Existing galleries remain unassigned; changing the current
  watermark never changes previously created galleries. Gallery and thumbnail
  derivatives use the gallery snapshot at the top right. Original bytes are not
  modified. An authenticated admin can retry derivative processing in batches
  of up to ten media records.
- **Implemented in source:** The Replace photo button is removed only from
  Uploaded Photos cards. Replacement backend and version history remain intact.
- **Applied to local Docker development database:**
  `20261209100000_gallery_watermark_snapshot` adds
  `WatermarkAsset`, `StudioSettings`, and a nullable Gallery watermark reference.
  Prisma reported it applied to local `dds_photographer` on 2026-12-09. The
  database retained 12 galleries and 94 media records, with all existing gallery
  snapshots null. This does not establish migration status for Supabase or any
  other database.

> Verified against the current workspace source tree on 2026-12-09.
> Update this file whenever implementation status changes.

## Gallery error logging — 2026-12-16

- **Implemented in source:** Face-search server failures and client-observed
  search failures are recorded per gallery in `GalleryErrorLog`.
- **Implemented in source:** Each gallery retains at most 50 newest error rows;
  older rows are deleted as new rows arrive. The admin gallery page displays the
  latest rows without exposing raw exception details to guests.
- **Migration required:** Apply
  `20261216120000_gallery_error_logs` before deploying the error-log paths.

## Status definitions

- **Implemented:** Present in source/schema/configuration and usable in the repository.
- **Selected — not implemented:** Owner-approved future direction, not integrated.
- **Evaluation only:** Research/prototype scope, not production-approved.
- **Deferred / on hold:** Do not implement until explicitly reopened.
- **Unknown / unverified:** Evidence is insufficient; do not infer success.

## Implemented

### Public website

- Next.js 16 App Router and React 19 JavaScript application.
- Homepage composition: Navbar, Hero, About, Portfolio, Services, Footer.
- Contact page at `/contact`.
- Central public content in `src/features/public-site/content/site-content.js`.
- Placeholder photography and temporary contact/business content remain in use.
- Responsive image delivery through `next/image` in the public site.

### Public motion

- CSS 3D hero depth tunnel and viewfinder, with GSAP / ScrollTrigger orchestration.
- Curved collection wall, photo viewer, and stacked service cards.
- Reduced-motion and mobile layouts simplify the effects.

### Private-gallery foundation

- Gallery page: `src/app/gallery/[token]/page.js`.
- Media handler: `src/app/gallery/[token]/media/[mediaId]/route.js`.
- Development preview: `src/app/gallery/preview/route.js`.
- Signed gallery-link token: 30-day expiry, nonce, gallery ID, token version.
- Token version check supports revoking older gallery links.
- Visitor access cookie: 12-hour expiry, HTTP-only, SameSite=Lax, `/gallery` path,
  Secure in production.
- Gallery entry captures name, mobile, email, and current gallery-entry consent.
- Media is resolved inside the validated gallery; non-cover media requires a
  gallery-scoped visitor grant.
- Prisma/PostgreSQL adapter and local development adapter.
- Media delivery is server-side through the configured storage adapter. The
  existing gallery token and visitor-cookie checks remain in place; production
  storage provisioning and delivery have not been verified.
- `/gallery/preview` is unavailable in production or when `DATABASE_URL` is set.

### Development gallery storage - local PostgreSQL BYTEA

- Supabase PostgreSQL remains the main application database for galleries,
  users, visitors, media metadata, versions, derivatives, processing jobs, and
  Trash as applicable.
- The separate local PostgreSQL 18 database `photographer_media_dev` stores
  development image bytes in BYTEA. The application connects with
  `LOCAL_MEDIA_DATABASE_URL`; Prisma `DATABASE_URL` and `DIRECT_URL` remain
  Supabase connections. The local binary table is not part of Prisma schema.
- New development uploads explicitly use `LOCAL_POSTGRES`, independent of an
  old `STORAGE_PROVIDER=supabase` setting. Supabase Storage remains available
  only for already-recorded legacy objects. R2 is inactive.
- Uploads use a stable media UUID and key, create pending Supabase metadata,
  write and verify bytes/checksum locally, then mark the media READY and audit
  it. Pending, deleting, and trashed media are excluded from guest delivery.
- Admin and guest previews remain private and authorized. Deletion collects
  the main key, every version original, and all derivative keys; Trash leases,
  retryable object removal, and audit events preserve recovery state.
- The SQL schema and new Supabase migration are prepared in the working tree;
  the local SQL file must be run manually in pgAdmin. The Supabase migration
  has not been applied. Windows-host PostgreSQL checks must be run from the
  user's Windows runtime because the managed coding environment is isolated.

### Database

Current Prisma models:

- `Gallery`
- `GalleryMedia`
- `GalleryVisitor`
- `AdminUser`
- `AdminLoginRateLimit`
- `AdminSession`
- `AdminAuditEvent`
- `AdminInvitation`
- `UploadSession`
- `UploadFile`
- `MediaVersion`
- `MediaDerivative`
- `ProcessingJob`
- `MediaTrash`
- `GalleryFaceSearchConsent` (development-only consent evidence)
- `DevelopmentMediaMapping` (development-only Next.js/Python media mapping)

These Phase 6 foundation models exist in the schema and migration history, but
their presence does not mean complete upload, processing, or cleanup workflows
are implemented. Development-only face-search consent and media-mapping models
are present; they do not represent production biometric storage or approval.

## Selected — not implemented

- One shared six-digit gallery PIN (owner-selected 2026-12-02; PIN/QR flow not implemented).
- Extendable gallery expiry.
- Production private photo storage remains a separate decision; Cloudflare R2
  is the selected target, not provisioned or production-approved.
- Redis + BullMQ photo-processing jobs.
- Admin authentication architecture approved by ADR-001 on 2026-11-14. The admin
  foundation is now partially implemented; remaining Phase 5 work is tracked below.

### Phase 5 admin foundation — partially implemented

- Admin schema and migration for one provisioned account, hashed sessions, and
  audit events are implemented.
- Argon2id password verification, required TOTP MFA, one-time provisioning CLI,
  admin-scoped HTTP-only session cookies, 12-hour idle/7-day absolute expiry,
  logout/all-session revocation, progressive login cooldown, and protected routes
  are implemented.
- Dashboard overview and gallery listing/creation/editing/activation controls are
  implemented, including private-link display, immediate token revocation, safe
  gallery deletion, and basic development gallery image upload/removal. Gallery
  PIN/QR flow, gallery expiry policy, Phase 6 processing, and production storage
  readiness remain incomplete.
- Production resumable uploads, private derivatives, and processing pipeline.
- No production photo worker processor exists yet. The current queue factory
  cannot cancel an already-running BullMQ job; any future processor must
  re-check media deletion/storage state immediately before writing objects.
- QR-code generation.

## Phase 6 — Approved / Planned, not implemented

Documentation for the Photo Upload & Processing Pipeline is complete:

- Product specification completed.
- Storage and processing architecture documented.
- Database proposal and ERD documented.
- Security architecture and upload workflow documented.
- Roadmap and deployment documentation updated.

Actual Phase 6 implementation remains pending. The basic local PostgreSQL
development upload path is separate from Phase 6. Do not claim R2, BullMQ, upload
sessions, a photo worker, derivative processing, or a direct R2 upload workflow
as implemented Phase 6 features. Cloudflare R2 is reserved for future production
storage and is not active; Redis/BullMQ remains selected but live Upstash/BullMQ
compatibility is unverified, and the separate worker is still pending.

## Face search - development integration implemented; production not implemented

- **Phase 1 - evaluation complete:** pinned YuNet and OpenCV SFace ONNX models,
  source/checksum verification, alignment, and 128-dimensional embedding checks
  remain evaluation-only.
- **Phase 2 - evaluation complete:** the isolated processing engine handles
  synthetic image validation, detection, alignment, embedding, cosine
  comparison, and zero/one/multiple-face outcomes. It is not connected to a
  production database.
- **Development integration implemented:** the separate Python development
  service under `ai-service/development/` supports authorized gallery
  registration, participant registration, consent, indexing, replacement,
  deletion, withdrawal, and gallery-scoped search for local test data. The
  Next.js routes under `/gallery/[token]/find-my-photos` keep the Python secret
  server-side, require the signed visitor grant and separate consent, and map
  only current authorized gallery media into browser results.
- The Find My Photos UI supports explicit unchecked-by-default consent,
  withdrawal, validated selfie selection, loading/error/no-match states, and
  private gallery result rendering. The current UI and integration are
  development-only and are not production face search.
- The root FastAPI production-boundary service still exposes health/readiness
  only, rejects non-empty request bodies, defaults `FACE_SEARCH_ENABLED` to
  `false`, and fails startup if the flag is enabled. Readiness does not connect
  to a database. The separate evaluation API remains isolated.
- Synthetic assertion and replay modules remain reference/test code. The
  process-local replay ledger, fixed test key, and SQLite reference store are
  not production authorization, replay protection, or database structures.
- **Production face search remains not implemented.** No production
  face-search/index/delete endpoint, production assertion issuer, or production
  biometric processing exists. Production schema, retention, identity,
  privacy, licensing, and operational gates remain open.
  `FACE_SEARCH_ENABLED=false` remains mandatory.
- Selected target architecture remains YuNet + OpenCV SFace ONNX, a separate
  FastAPI/Uvicorn service, and PostgreSQL + pgvector (128 dimensions). MTCNN,
  PyTorch, and Torchvision remain excluded from the initial implementation.

## Deferred / on hold

- Cloudflare Stream and all video features. Current scope is photos only.
- Payments, favorites, multi-studio SaaS, and mobile apps are not approved for the
  current scope.

## Important privacy distinction

`GalleryVisitor.consent` and `consentedAt` record the unchecked-by-default
terms-style consent covering gallery entry and optional face-search processing.
The development route records face-search notice/version evidence, timestamp,
withdrawal, and gallery/visitor scope. No selfie is processed unless the guest
actively chooses to search, and ordinary gallery entry does not itself trigger
face processing.

## Known policy details still open

- Default and maximum gallery lifetime.
- Retention/deletion schedule and backup expiry.
- Gallery PIN storage, rotation/reissue, and abuse-control mechanisms/thresholds.
- R2 bucket layout, upload authorization, derivatives, and lifecycle rules.
- BullMQ worker deployment, retries, idempotency, and monitoring.
- Face-search notice wording, data lifecycle, model/license review, thresholds,
  false-match handling, and deletion behavior.

## CI / verification snapshot

The reviewed PR head had a successful Vercel deployment status. No GitHub Actions
lint, test, formatting, or build check-runs were returned for that commit. This is
not equivalent to a passing full CI pipeline.

Package scripts currently include `lint`, `test` (`node --test`), `format:check`,
and `build`. Run them locally or add a CI workflow to obtain explicit results.

## Public-camera refinement update — 2026-11-13

**Superseded on 2026-12-09:** The camera/LCD implementation described below was
replaced by the CSS depth tunnel described above. This section is historical.

- **Partially implemented:** the public hero now receives a viewport coordinate
  from the named `Screen` node in `public/cameras/camera.glb`. The HTML featured
  photograph remains hidden until that projected LCD coordinate is available,
  avoiding the former fixed viewport-origin approximation.
- **Verified:** `npm run lint` and `npm test` passed after this change.
- **Not verified:** visual behavior across desktop, tablet, mobile, and reduced
  motion. `npm run build` did not complete in this environment: Next left a
  `.next/lock` file while no build worker remained running. Repository-wide
  `npm run format:check` also fails on existing formatting issues across 82
  files; the three changed source files were formatted individually.
- The repeatable LCD preview, full curved photograph sequence, contact lens CTA,
  and end-to-end persistent-camera behavior remain **Partially Implemented**
  pending runtime verification. No storage, admin, video, or contact-delivery
  functionality was added.

## Docker environment update — 2026-11-14

- **Partially implemented:** `Dockerfile`, `docker-compose.yml`, `.dockerignore`,
  and `.env.docker.example` define a Node 22 standalone Next.js application,
  private PostgreSQL 16 service, named database volume, non-root runtime user,
  and opt-in Prisma migration service.
- **Implemented configuration:** runtime requires `DATABASE_URL`, Prisma CLI uses
  `DIRECT_URL`, and production gallery tokens require `GALLERY_TOKEN_SECRET`.
  The Compose file supplies neither secrets nor a host database port.
- **Verified:** Docker Engine 29.6.1 was available and `docker compose config
--quiet` passed using only a temporary copy of the placeholder example file.
- **Not verified:** the image build, startup, database connectivity, and HTTP
  smoke test. Repeated `docker build` attempts stopped during `npm ci` after an
  invalid/damaged-lockfile warning and produced no image. No migrations were run.

## Phase 3 motion refinement update — 2026-11-14

- **Partially implemented:** hero photo choreography now uses a multi-point,
  reversible curved keyframe trajectory with restrained rotation and layered
  scaling; the persistent camera fades back into the composition across later
  public sections.
- **Improved:** reduced-motion mode keeps the camera visible as a static scene,
  disables cinematic scroll choreography, and keeps the shutter hidden.
- **Verified:** lint and the existing five unit tests passed.
- **Not verified:** browser visual behavior at desktop/tablet/mobile sizes,
  reduced-motion runtime behavior, console errors, and the production build;
  browser automation could not safely bind to the existing Windows Chrome tab,
  and the build stalled during optimized production-build creation.

## SFace Phase 3 handoff - 2026-12-05

- **Complete for synthetic development; partial for production.** The root AI
  service exposes health/readiness only, rejects non-empty bodies, starts only
  with `FACE_SEARCH_ENABLED=false`, and performs no database readiness probe.
  The isolated evaluation API remains separate and uses only synthetic fixtures.
- **Diff audit:** the YuNet/SFace evaluation engine and model adapter files are
  unchanged. No Prisma schema, AI database migration, production endpoint,
  assertion issuer, or production database connection was added. Docker Compose
  explicitly sets `FACE_SEARCH_ENABLED=false`.
- **Verified:** AI-service tests: 76 passed, 29 skipped, 1 Starlette/httpx
  deprecation warning. All 29 skipped tests require a disposable PostgreSQL
  integration database that was not configured. Evaluation tests: 179 passed,
  4 skipped, 1 same deprecation warning; skipped cases require the isolated
  evaluation-container conditions. Python compilation, Docker Compose config
  validation, and `git diff --check` passed.
- Phase 4 remains **NOT READY FOR IMPLEMENTATION**. The current decision and
  evidence checklist is in
  [`docs/architecture/phase4-decision-closure-report.md`](docs/architecture/phase4-decision-closure-report.md).

### Face-search phase statuses

| Phase   | Status                                                     |
| ------- | ---------------------------------------------------------- |
| Phase 1 | Complete for evaluation                                    |
| Phase 2 | Complete for evaluation                                    |
| Phase 3 | Complete for synthetic development; partial for production |
| Phase 4 | Not ready for implementation                               |
| Phase 5 | Partial; production readiness blocked                      |
