# Private Gallery — Product Specification

**Status:** Foundation implemented; production delivery incomplete  
**Last reconciled:** 2026-10-27

**Development storage update:** On 2026-12-06, Supabase Free Plan Storage was
selected for development and manual testing only. The application database
continues to own gallery and media records. This does not approve a production
storage provider or plan; see [Gallery development storage setup](../operations/gallery-development-setup.md).

## 1. Purpose

A private gallery gives invited guests access to photographs from one wedding or event. A guest must only see media belonging to the gallery they are authorized to enter.

The current implementation is a foundation, not a complete production gallery platform.

## 2. Actors

- **Gallery guest:** receives a private link and views event photos.
- **Photographer/admin:** future actor who creates, configures, publishes, extends, closes, and revokes galleries.
- **System:** validates link/access, records visitor entry, and serves gallery-scoped media.

## 3. Access model and current behavior

### Implemented

- Route: `/gallery/[token]`.
- Signed gallery-link token includes gallery ID, random nonce, token version, issue time, and expiry.
- Link token duration is currently 30 days.
- Token validation checks signature, expiry, gallery availability, active state, and token version.
- Token-version mismatch supports revocation of previously issued links.
- A guest without a valid gallery-scoped visitor cookie sees the entry form.
- Entry form collects name, mobile, email, and one combined gallery/face-search consent.
- Server validates input, normalizes email, upserts visitor by gallery/email, and grants access.
- Visitor access cookie is signed, HTTP-only, SameSite=Lax, scoped to `/gallery`, Secure in production, and lasts 12 hours.
- Non-cover media requires a valid gallery-scoped visitor grant.
- Media is resolved inside the validated gallery; IDs from another gallery must not be accepted.

### Development image management - IMPLEMENTED / DEVELOPMENT ONLY

- The existing admin gallery page creates galleries and supports adding images
  to an existing gallery. The current server route validates the actual image
  signature, accepts JPEG/PNG/WebP/AVIF/GIF up to 15 MB, and uploads through the
  server-only provider adapter.
- In development/manual testing, configure a private Supabase Storage bucket.
  The existing application database stores `GalleryMedia` metadata, provider,
  and private object path; it is not moved to Supabase.
- Admin-only media previews and deletion are scoped to the authenticated admin
  and gallery. Guest image delivery remains server-side and follows the
  existing signed-link, gallery-entry, and visitor-cookie rules.
- This basic workflow is not the Phase 6 resumable upload, processing,
  derivative, Trash, or production delivery implementation.

### Selected but not implemented

- One shared six-digit PIN per gallery, owner-selected 2026-12-02; implementation details pending.
- Extendable gallery expiry.
- Photographer/admin controls for PIN/QR and extendable expiry lifecycle.
- QR-code generation and distribution workflow.
- Production storage provider, plan, security controls, retention, backups,
  migration, and production media delivery.

Do not describe the current gallery entry form as already PIN- or password-protected. The selected PIN/QR flow is future functionality. No OTP, separate password, or guest account is required in the selected guest flow. PIN storage, rotation, and abuse controls remain unspecified.

## 4. Intended guest journey

1. Guest opens a gallery link or scans a future QR code.
2. System validates link signature, token expiry, gallery state, and token version.
3. Guest enters the gallery's shared PIN after scanning its QR code; PIN handling is not yet implemented.
4. Guest completes the gallery-entry form and accepts the gallery-entry notice/consent.
5. Server validates fields and consent.
6. Server records or updates the visitor in the context of that gallery.
7. Server issues a signed gallery-scoped visitor grant.
8. Guest views the gallery and opens authorized photos.
9. When the visitor grant expires, the guest must re-enter through the approved access flow.

The exact ordering of password and visitor-details collection is a product decision to confirm during the admin/security design. Whichever order is selected, password verification and visitor authorization must remain distinct checks.

## 5. Gallery content experience

- Gallery content is photo-only in the current scope.
- Guests can view only photos assigned to the current gallery.
- Cover media may be available before visitor authorization as currently implemented; non-cover media requires the visitor grant. Preserve this behavior only if it remains consistent with the approved product design.
- Media ordering is represented by `sortOrder`; cover state by `isCover`.
- Gallery media must not expose internal storage keys or unrestricted object URLs.
- Loading, empty, and failure states should be understandable and recoverable.
- Video is out of scope; Cloudflare Stream is on hold.

## 6. Visitor information and consent

Current required entry fields:

- Name
- Mobile number
- Email address
- Explicit gallery-entry consent

Current validation limits are implemented in `src/features/private-gallery/validation.mjs`: name 80 characters, mobile 24 characters, email 254 characters, with server-side validation. The product spec does not add further mandatory personal-data fields.

The current `GalleryVisitor.consent` and `consentedAt` fields record the single
terms-style consent covering gallery entry and optional face-search processing.
The checkbox remains unchecked by default. Face search is only processed when a
guest actively submits a selfie, and the guest can withdraw face-search consent
later.

## 7. Access failure states

The product must handle:

- Invalid or malformed link.
- Expired link.
- Revoked link / token-version mismatch.
- Gallery inactive or outside its availability window.
- Incorrect gallery PIN (once implemented).
- Missing or expired visitor grant.
- Media not found in this gallery.
- Temporary service/storage failure.
- Empty gallery or no published photos.

Messages must not disclose whether unrelated gallery IDs, visitors, or storage objects exist. Provide a safe retry or contact-photographer path where appropriate.

## 8. Gallery lifecycle

Gallery availability (`opensAt`, `closesAt`), link-token expiry (currently 30 days), visitor cookie expiry (currently 12 hours), and data retention/permanent deletion are separate concepts.

Extendable expiry is selected, but default duration, maximum lifetime, extension rules, and retention schedule remain open. Extending gallery availability must not silently extend an already-issued token or cookie unless that behavior is explicitly approved and designed.

## 9. Privacy and security requirements

- Every gallery and media read is scoped to the validated gallery.
- Link revocation must prevent old token versions from granting access.
- Visitor grants must be gallery-scoped and time-limited.
- PIN storage and verification method require a technical decision before implementation.
- PIN attempts require abuse controls; never log the PIN or place it in URLs.
- Face-search is optional in use; the combined terms-style consent is required for gallery entry, but no selfie is processed unless the guest chooses to search.
- Define deletion/retention for visitor records and media before production launch.
- Do not use public object URLs for private photographs.

## 10. Open decisions

- PIN storage/verification, rotation/reissue, attempt limiting, throttling, and monitoring.
- Default/max gallery availability and extension permissions.
- Guest re-entry behavior after cookie expiry.
- Cover visibility before visitor entry.
- QR destination/redirect behavior.
- Gallery close/reopen semantics.
- Retention/deletion and backup-expiry schedule.
- Guest-facing support/contact path.
