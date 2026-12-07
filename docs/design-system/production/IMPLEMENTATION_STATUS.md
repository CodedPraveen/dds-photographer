# Implementation Status

> **Project:** DDS Photographer
> **Last verified against repository source:** 2026-10-26
> **Architecture authority:** Repository architecture documents, Mermaid diagrams, and ADRs.

## Current stage

The public website, camera-led motion experience, and first private-gallery foundation
are implemented. Phase 5 — Admin Dashboard and Production Readiness is partially
implemented; production readiness and remaining policy work are not complete.

### Phase 5 admin foundation — Partially Implemented

Implemented: approved one-account Argon2id/TOTP authentication, one-time provisioning
CLI, encrypted TOTP storage, hashed database sessions, admin-scoped secure cookies,
session expiry and revocation, persistent progressive login cooldown, password
change, audit-event writes/review, protected dashboard routes, gallery
create/list/edit/activate/deactivate operations, private-link display, immediate
token revocation, safe gallery deletion, and repeatable session cleanup.

Not implemented: security-reset recovery flow, shared gallery PIN/QR access, gallery
expiry policy, uploads, R2 delivery, and production operational verification.

## Implemented scope

### Foundation and public website

- Next.js 16, React 19, JavaScript, and App Router under `src/app/`.
- Tailwind CSS v4, global CSS, CSS Modules, and design tokens.
- Public homepage and `/contact`.
- Navbar, Hero, About, Portfolio, Services, Contact, and Footer components.
- Centralized replaceable development content and placeholder photography.

### Camera-led motion

- Lazy React Three Fiber camera scene using `public/cameras/camera.glb`.
- GSAP / ScrollTrigger choreography.
- Demand-rendered camera canvas.
- Reduced-motion/static fallback.
- Services interaction can update the camera composition.

### Private-gallery foundation

- Private gallery route at `/gallery/[token]`.
- Signed 30-day gallery-link token with nonce, gallery ID, and token version.
- Token-version validation supports revoking earlier links.
- Visitor entry form with server-side validation.
- Current gallery-entry consent capture.
- Signed 12-hour HTTP-only, gallery-scoped visitor access cookie.
- Gallery-scoped media route and authorization check.
- Prisma/PostgreSQL and local development repository adapters.
- Development preview route unavailable in production or when `DATABASE_URL` is set.

This is a foundation, not a complete production photo-delivery platform. The inspected
media route returns 503 for non-development storage keys because production storage
delivery is not implemented.

## Roadmap status

| Workstream                                         | Status                                             |
| -------------------------------------------------- | -------------------------------------------------- |
| Phase 0 — Architecture and baseline audit          | Complete                                           |
| Phase 1A / 1B — Application foundation             | Complete                                           |
| Phase 2 — Public marketing website                 | Complete                                           |
| Phase 3 — Camera-led motion experience             | Partially implemented; visual verification pending |
| Phase 4 — Private-gallery foundation               | Complete                                           |
| Phase 5 — Admin dashboard and production readiness | Partially implemented                              |
| Production photo upload / processing pipeline      | Not implemented                                    |
| Face-search implementation                         | Evaluation Only prototypes; production Not Implemented |
| Video                                              | On hold                                            |

Use `docs/design-system/architecture/13-roadmap.md` for the current detailed plan.

## Face Search product direction � 2026-12-07

The [official five-phase Face Search roadmap](../../ai/FACE_SEARCH_ROADMAP.md)
defines the intended complete product. Recognition evaluation is **Evaluation
Only**, with authorized accuracy and calibration still blocked by missing
cohorts. Background indexing is **Planned**; gallery-search prototypes are
**Evaluation Only**. Visitor selfie search is **Planned**. QR delivery and
personalized galleries are **Partially Implemented** only through the existing
private-gallery authorization foundation; QR/PIN and personalized results are
**Not Implemented**.

Production face-search phases require separate approval and verification.
`FACE_SEARCH_ENABLED=false` remains mandatory. The current Prisma schema has no
production face-search consent or embedding model. `GalleryVisitor.consent`
continues to mean gallery-entry consent only. Local isolated evaluation tests
do not establish deployed production behavior.

## Owner decisions

| Area                   | Direction                                                   | Status                           |
| ---------------------- | ----------------------------------------------------------- | -------------------------------- |
| Guest gallery access  | Shared six-digit PIN per gallery                          | Owner-selected; not implemented   |
| Gallery expiry         | Extendable                                                  | Selected; policy details pending |
| Photo storage          | Cloudflare R2                                               | Selected; not integrated         |
| Background processing  | Redis + BullMQ                                              | Selected; not integrated         |
| Video                  | Cloudflare Stream                                           | On hold; photo-only scope        |
| Face pipeline          | YuNet + SFace ONNX + OpenCV + FastAPI + PostgreSQL/pgvector | Evaluation Only; production Not Implemented |
| Face-search consent    | Separate, explicit, optional opt-in                         | Required before processing       |

## Current data model

`prisma/schema.prisma` currently defines:

- `Gallery`
- `GalleryMedia`
- `GalleryVisitor`
- `AdminUser`
- `AdminSession`
- `AdminAuditEvent`

Do not describe future admin, upload-job, face-consent, embedding, or processing
models as existing.

The existing visitor consent fields are gallery-entry consent only. They must not be
used as face-search consent.

## Production requirements not yet completed

- Admin authentication and authorization.
- Gallery creation and management UI.
- Shared gallery PIN implementation, storage, rate limiting, rotation/reissue.
- Extendable expiry controls and retention/deletion policy.
- Production PostgreSQL configuration, migrations, backups, restore testing.
- Cloudflare R2 private storage and authorized media delivery.
- Redis/BullMQ workers and processing pipeline.
- Upload verification, derivatives, monitoring, and operational recovery.
- Production face-search implementation approval, consent flow, and data lifecycle under the five-phase product roadmap.

## Verification notes

`package.json` defines:

- `npm run lint`
- `npm test` (`node --test`)
- `npm run format:check`
- `npm run build`

These scripts must be run to claim local validation. A successful Vercel preview
deployment does not prove lint, test, formatting, or build checks all passed.

For the PR head reviewed on 2026-10-26, GitHub returned a successful Vercel deployment
status and no GitHub Actions lint/test/format/build check-runs. Do not report full CI
as passing based on that result.

## Public experience refinement — status update (2026-11-13)

The camera-led motion foundation remains implemented as described in the existing status record. A follow-on cinematic refinement has now been documented, but **the refinement itself is not implemented or verified**.

| Refinement item                                                                  | Status                                               |
| -------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Existing R3F / Three.js camera scene and GSAP / ScrollTrigger foundation         | Implemented (baseline)                               |
| Camera LCD anchor projected to a responsive screen coordinate for image spawning | Planned; not verified as implemented                 |
| First photograph visibly emerging from the LCD                                   | Planned; not verified as implemented                 |
| Repeatable LCD preview and curved upward photo reveal sequence                   | Planned; not verified as implemented                 |
| Layered printed-photo landing composition                                        | Planned; not verified as implemented                 |
| Camera remains a companion across all public sections                            | Design requirement; end-to-end behavior not verified |
| Section-specific camera behavior for About / Experience                          | Planned refinement; not verified                     |
| Camera-lens-inspired Contact call to action                                      | Design requirement; implementation not verified      |
| Shutter-inspired footer ending                                                   | Design requirement; implementation not verified      |

### Public-camera refinement implementation attempt — 2026-11-13

The hero's HTML photo stack now waits for an event emitted from the camera model's
named `Screen` node, projected through the active R3F camera into viewport
coordinates. This replaces its fixed CSS placement as the initial photograph
origin. The existing GSAP timeline remains responsible for the scroll path and
layered reveal.

| Refinement item                                                 | Status                                                                             |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Projected `Screen`-node coordinate supplied to hero photo stack | Partially Implemented; code checked by lint and unit tests                         |
| Visual LCD alignment across supported breakpoints               | Not verified at runtime                                                            |
| Full repeatable camera-to-photo journey                         | Partially Implemented; existing choreography remains, runtime verification pending |

Verification on 2026-11-13: `npm run lint` and `npm test` passed. Repository-wide
format checking reports pre-existing issues in 82 files. The production build did
not finish because Next left a stale `.next/lock` without a running build worker.
Do not elevate the refinement to Implemented until runtime and production-build
verification succeed.

Code and local checks changed as recorded above; no deployment changed. Do not infer implementation completion from the design specifications. Verify each item against source and runtime behavior before moving it to Implemented.

See:

- `docs/design-system/architecture/13-roadmap.md`
- `docs/design-system/design/MOTION_GUIDELINES.md`
- `docs/design-system/design/components/HERO_SECTION.md`

## Docker environment — 2026-11-14 (historical) / 2026-11-15 verification

| Item                                                                                    | Status                                                        |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Multi-stage Node 22 Dockerfile with standalone Next.js output and non-root runtime user | Implemented configuration; image build unverified             |
| Docker Compose app and PostgreSQL 16 services with private network and named volume     | Implemented configuration; Compose syntax verified            |
| Prisma migration service                                                                | Implemented configuration; opt-in only, not run automatically |
| Runtime database connection                                                             | Planned verification; no migrations or container startup run  |

On 2026-11-15, Docker CLI was present but the Docker Desktop Linux engine was
inaccessible and `.env.docker` was not present, so image build, PostgreSQL health,
migration, application startup, HTTP smoke, and non-root runtime checks were not
run. The prior Compose syntax check remains historical evidence only.

`DATABASE_URL` is used by the production application; `DIRECT_URL` is read by
Prisma CLI configuration. `GALLERY_TOKEN_SECRET` remains required in production.
The image must be built and tested successfully before this environment is marked
Implemented end to end.

### Phase 3 cinematic refinement — Partially Implemented

The public motion orchestration now includes a multi-point curved photo path,
camera return states across later sections, and a visible static camera fallback
when reduced motion is preferred. Code-level lint and unit tests pass. Desktop,
tablet, mobile, reduced-motion runtime behavior, and production-build verification
remain outstanding; this refinement is not marked complete.
