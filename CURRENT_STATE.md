# DDS Photographer — Current State

> Verified against the `admin-work` branch source tree on 2026-11-22.
> Update this file whenever implementation status changes.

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

### Camera and motion

- Persistent camera experience in `src/features/motion/components/`.
- React Three Fiber / Three.js camera scene using `public/cameras/camera.glb`.
- GSAP / ScrollTrigger orchestration.
- Reduced-motion path and lazy camera loading.
- Services interaction communicates state to the camera scene.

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
- Non-development media storage delivery is not implemented; the inspected media
  route returns 503 for non-development storage keys.
- `/gallery/preview` is unavailable in production or when `DATABASE_URL` is set.

### Database

Current Prisma models:

- `Gallery`
- `GalleryMedia`
- `GalleryVisitor`
- `AdminUser`
- `AdminLoginRateLimit`
- `AdminSession`
- `AdminAuditEvent`

No production admin/user/face-search/job/upload model should be assumed to exist.

## Selected — not implemented

- One shared six-digit gallery PIN (owner-selected 2026-12-02; PIN/QR flow not implemented).
- Extendable gallery expiry.
- Cloudflare R2 private photo storage.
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
  implemented, including private-link display, immediate token revocation, and
  safe gallery deletion. Gallery PIN/QR flow, gallery expiry policy, uploads,
  and production media delivery remain unimplemented.
- Production uploads and private media delivery pipeline.
- QR-code generation.

## Phase 6 — Approved / Planned, not implemented

Documentation for the Photo Upload & Processing Pipeline is complete:

- Product specification completed.
- Storage and processing architecture documented.
- Database proposal and ERD documented.
- Security architecture and upload workflow documented.
- Roadmap and deployment documentation updated.

Actual Phase 6 implementation remains pending. Do not claim R2, BullMQ, upload
sessions, a photo worker, derivative processing, or a direct R2 upload workflow
as implemented Phase 6 features. Cloudflare R2 and Redis/BullMQ remain selected
but not integrated; Upstash/BullMQ compatibility remains to be validated, and
the separate worker is still pending.

## Selected — not implemented: face-recognition architecture

- YuNet detects faces and returns bounding boxes/landmarks.
- OpenCV handles image processing and runs YuNet and SFace ONNX inference.
- SFace ONNX generates embeddings from aligned face regions.
- A separate Python FastAPI/Uvicorn service will expose processing/search APIs.
- PostgreSQL + pgvector will store and similarity-search embeddings.
- MTCNN, PyTorch, and Torchvision are excluded from the initial implementation.

## Deferred / on hold

- Cloudflare Stream and all video features. Current scope is photos only.
- Payments, favorites, multi-studio SaaS, and mobile apps are not approved for the
  current scope.

## Important privacy distinction

`GalleryVisitor.consent` and `consentedAt` are current gallery-entry consent fields.
They must not be reused as face-search consent. Face-search requires a separate
purpose-specific optional affirmative choice, an unchecked-by-default control,
notice/version evidence, timestamp, withdrawal, and deletion lifecycle. Ordinary
gallery access must remain available to guests who decline face search.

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
