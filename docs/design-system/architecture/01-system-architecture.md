# System Architecture

> Updated 2026-10-26. Repository architecture records are the authority. This file separates verified current code from owner-selected future direction.

## 1. Product boundary

DDS Photographer is a single-photographer business website with a public portfolio, private wedding/event galleries, and a future photographer/admin platform. A photo upload pipeline is planned. A development-only face-search integration exists for explicitly authorized local galleries through Next.js and a separate FastAPI service; production face search and biometric processing require separate privacy approval. This is not currently a multi-studio SaaS product.

## 2. Current implemented architecture

```mermaid
flowchart TD
    Guest["Public visitor / gallery guest"]
    Browser["Browser"]
    Next["Next.js 16 App Router"]
    Motion["GSAP + React Three Fiber"]
    Gallery["Private-gallery server feature"]
    Token["Signed gallery-link validation"]
    Cookie["Signed 12-hour HTTP-only access cookie"]
    Repo["Gallery repository boundary"]
    Local["Local JSON development adapter"]
    Prisma["Prisma 7 + PostgreSQL adapter"]
    DB[("PostgreSQL")]
    Placeholder["Server-generated development media"]

    Guest --> Browser
    Browser --> Next
    Next --> Motion
    Next --> Gallery
    Gallery --> Token
    Gallery --> Cookie
    Gallery --> Repo
    Repo --> Local
    Repo --> Prisma
    Prisma --> DB
    Gallery --> Placeholder
```

### Public website

Next.js renders Navbar, Hero, About, Portfolio, Services, Contact, and Footer. GSAP/ScrollTrigger orchestrates scroll motion; a lazy React Three Fiber canvas renders the camera. Static fallback and reduced-motion behavior preserve usability if WebGL/motion is unavailable.

### Private gallery

- `GET /gallery/[token]` validates a signed token on the server.
- Visitors without a valid gallery-scoped cookie see the entry form.
- The form collects name, mobile, email, and current gallery-entry consent.
- The server validates/upserts the visitor and issues a signed 12-hour, HTTP-only, SameSite=Lax cookie scoped to `/gallery`.
- Non-cover media requires a valid gallery-scoped visitor grant.
- The local adapter stores sample data under ignored `.data/private-gallery/` and serves generated placeholders.
- The Prisma adapter persists current gallery records when `DATABASE_URL` is configured.

Current gallery-entry consent is not face-search consent. Development-only face-search consent, withdrawal, indexing, and search routes exist for authorized local test galleries; production face-search processing does not.

## 3. Current code boundaries

| Responsibility           | Location                        |
| ------------------------ | ------------------------------- |
| App routes/pages         | `src/app/`                      |
| Public-site feature      | `src/features/public-site/`     |
| Motion feature           | `src/features/motion/`          |
| Private-gallery feature  | `src/features/private-gallery/` |
| Generic UI               | `src/components/ui/`            |
| Shared libraries         | `src/lib/`                      |
| Site configuration       | `src/config/`                   |
| Design tokens            | `src/styles/tokens.css`         |
| Prisma schema/migrations | `prisma/`                       |

Secrets, signing, persistence, and authorization stay in server-only modules. Never send signing secrets, storage credentials, or private object keys to client components.

## 4. Selected target direction — not implemented

```mermaid
flowchart TD
    Admin["Photographer / Admin"]
    AdminUI["Future Admin UI"]
    App["Next.js app + server authorization"]
    DB[("PostgreSQL + Prisma")]
    R2[("Cloudflare R2 - private photos")]
    Queue["Redis + BullMQ"]
    Worker["Photo processing worker"]
    Guest["Guest browser"]
    Gallery["Authorized private photo gallery"]
    Consent["Separate optional face-search consent"]
    FastAPI["FastAPI face service\nSELECTED_NOT_INTEGRATED"]
    OpenCV["OpenCV processing/inference\nSELECTED_NOT_INTEGRATED"]
    YuNet["YuNet detection\nSELECTED_NOT_INTEGRATED"]
    SFace["SFace ONNX embeddings\nSELECTED_NOT_INTEGRATED"]
    Vector[("PostgreSQL + pgvector\nSELECTED_NOT_INTEGRATED")]

    Admin --> AdminUI --> App
    App --> DB
    App --> R2
    App --> Queue --> Worker --> R2
    Guest --> Gallery --> App
    App --> R2
    Consent --> FastAPI --> OpenCV --> YuNet --> SFace --> Vector
```

Selected but not integrated:

- Cloudflare R2 for private photo objects.
- Redis + BullMQ for asynchronous photo processing.
- One owner-selected shared six-digit PIN per gallery; not implemented.
- Extendable gallery expiry; exact defaults and retention rules pending.
- YuNet + SFace ONNX + OpenCV + FastAPI + PostgreSQL/pgvector; selected, not integrated.
- Cloudflare Stream on hold; current scope is photos only.

## 5. Guest access and face-search consent

Intended future guest flow: scan the gallery QR code, enter its shared six-digit PIN, provide the required contact fields, complete gallery-entry requirements, receive a gallery-scoped grant, and view only media authorized for that gallery. No OTP, separate password, or guest account is required in the selected flow. PIN/QR handling is not implemented.

The shared PIN is an access code, not personal identity verification, and does not replace visitor consent or authorization. PIN storage, attempt limits, throttling, rotation/reissue, and monitoring need a technical decision before implementation. Never log the PIN.

Face search is a separate optional feature. Before any selfie, face crop, embedding, or matching operation:

- Show a standalone plain-language notice describing data collected, specific purpose, and use.
- Ask for a separate affirmative opt-in with an unchecked control.
- Do not bundle it with password entry, general gallery entry, or unrelated terms.
- Do not make ordinary gallery access conditional on opting in.
- Record notice/version, purpose, affirmative action, timestamp, and withdrawal state.
- Provide a withdrawal path and approved deletion/retention behavior.

A preselected checkbox is not an affirmative opt-in. A hidden or bundled terms link is not a substitute for a clear notice. This is the project's privacy-by-design requirement; consult the DPDP commencement notes in `10-security.md` before asserting a provision is currently in force.

## 6. Out of current scope

Video (Cloudflare Stream is on hold), admin dashboard/authentication, R2 upload/delivery integration, Redis/BullMQ workers, multi-studio SaaS, mobile app, and payments. Face recognition remains unimplemented pending privacy and production-readiness gates.

## 7. Change control

Before implementing future components, read the relevant repository architecture document, Mermaid diagram, roadmap, and product specification. If records conflict, stop and report the exact conflict. Never silently promote a planned component to implemented status.
