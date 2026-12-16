# Architecture overview

## Product boundary

`IMPLEMENTED` DDS Photographer is a single-photographer business website with a
public portfolio and a first private wedding/event gallery foundation. It is not a
multi-tenant SaaS product. The current product scope is photos only.

## Current implementation

- `IMPLEMENTED` Next.js App Router, React, JavaScript, Tailwind CSS v4.
- `IMPLEMENTED` Public pages and camera-led motion using React Three Fiber/Three.js
  and GSAP/ScrollTrigger.
- `IMPLEMENTED` `/gallery/[token]`, signed 30-day gallery-link tokens, token
  version checks, visitor-entry validation, and a signed 12-hour gallery cookie.
- `IMPLEMENTED` Prisma models `Gallery`, `GalleryMedia`, `GalleryVisitor`,
  `AdminUser`, `AdminSession`, and `AdminAuditEvent`.
- `IMPLEMENTED` Local development adapter and Prisma/PostgreSQL adapter.
- `IMPLEMENTED / DEVELOPMENT ONLY` Supabase Storage adapter for private gallery
  objects in development and manual testing; gallery metadata remains in the
  existing application database. Admin upload, preview, and per-image removal
  are server-authorized; guest delivery uses the existing gallery access flow.
- `IMPLEMENTED` Supabase PostgreSQL remains the database foundation; Phase 6
  schema additions are proposed only.
- `APPROVED / PLANNED` Phase 6 Photo Upload & Processing Pipeline. The current
  Next.js application remains both frontend and backend; a separate photo
  worker process/container from the same repository is planned.
- `SELECTED_NOT_INTEGRATED` Cloudflare R2 remains the separate production
  storage target; the production provider, plan, controls, retention, backups,
  and migration remain unapproved decisions.
- `SELECTED_NOT_INTEGRATED` BullMQ with Upstash Redis as the selected queue
  backend; Upstash/BullMQ compatibility must be verified before implementation.
- `APPROVED_NOT_IMPLEMENTED` Admin authentication architecture in
  [ADR-001](../development/decisions/ADR-001-admin-authentication.md); the admin
  dashboard and implementation remain Phase 5 work. Upload/processing pipeline,
  the owner-selected gallery PIN flow, and extendable expiry policy remain planned or
  decision-dependent.
- `IMPLEMENTED / DEVELOPMENT ONLY` A Next.js face-search consent, withdrawal,
  selfie-search, and private-result flow for explicitly authorized `dev-face-*`
  galleries calls the separate local FastAPI development service. Production
  face search, production storage, and production biometric processing remain
  unapproved and disabled.
- `ON_HOLD` Video/Cloudflare Stream.

No Fastify or separate backend API application is part of the approved Phase 6
architecture. Face matching is deferred from Phase 6 and remains a separate
future architecture. See the [Phase 6 product specification](../product/MEDIA_PIPELINE.md),
[storage and processing architecture](storage-and-processing.md),
[gallery development storage setup](../operations/gallery-development-setup.md),
[database proposal](database.md), [security architecture](security.md),
[upload workflow](../diagrams/06-photo-upload-storage-flow.mmd),
[system context](../diagrams/01-system-context.mmd), and
[application architecture](../diagrams/02-application-architecture.mmd).

The face-search database and privacy design is
`TARGET ARCHITECTURE APPROVED — IMPLEMENTATION NOT YET COMPLETE`; see the
[Phase 4 design proposal](face-search-database-design-proposal.md) and the
[commercial production target](production-face-search-architecture.md). Its
approval does not claim implementation or production readiness. See the
[Phase 4 integrated architecture](phase4-integration-architecture.md) for the
end-to-end workflow, current architecture audit, API boundary, threat model,
performance and verification gates. It is a proposed technical integration
view and does not authorize implementation. See the
[Phase 4 final readiness audit](phase4-readiness-audit.md) for open decisions,
isolation findings, and migration prerequisites, and the
[Phase 4 owner decision register](phase4-owner-decisions.md) for unresolved
owner choices before implementation. The
[Phase 4 technical decision analysis](phase4-technical-decision-analysis.md),
[proposed database blueprint](phase4-proposed-database-blueprint.md),
[proposed API contracts](phase4-api-contracts.md),
[implementation roadmap](phase4-implementation-roadmap.md),
[owner approval checklist](phase4-owner-approval-checklist.md), and
[implementation readiness scorecard](phase4-implementation-readiness-scorecard.md)
are prior decision and review materials; implementation status remains controlled
by source evidence and the commercial production target. The
[independent Phase 4 architecture audit](phase4-independent-architecture-audit.md),
[security findings](phase4-security-findings.md),
[integration gap analysis](phase4-integration-gap-analysis.md), and
[final blocker register](phase4-final-blocker-register.md) record source-level
evidence and unresolved implementation gates; the [security foundation
verification](phase4-security-foundation-verification.md) records local
regression evidence and its limits. These documents do not claim production
implementation. The
[face-search Phase 5 readiness handoff](phase5-readiness-handoff.md) summarizes
remaining implementation and production gates for review; it does not authorize
Phase 5 work.

The commercial production target is now defined in
[Production Face Search Architecture](production-face-search-architecture.md).
That document approves the target topology and implementation direction while
keeping current implementation status separate. It does not enable production
face search or authorize customer-photo processing by itself.

## Change control

Owner-approved repository decisions and ADRs must be updated before implementation
of a new phase. ADR-001 was approved on 2026-11-14, but approval is architectural
and does not claim implementation. If documentation and code conflict, report the
exact conflict; do not silently promote an implementation status.
