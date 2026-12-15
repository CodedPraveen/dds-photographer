# ADR-003: Combined Gallery and Face-Search Consent

**Status:** Accepted by owner  
**Date:** 2026-12-16

## Decision

The gallery-entry form uses one unchecked-by-default terms-style checkbox. The
checkbox covers both storage of visitor details for gallery access and optional
face-search processing within that gallery.

Face-search remains optional in use. The application must not capture or process
a selfie unless the guest actively chooses the face-search workflow and submits
the selfie. Face-search withdrawal remains available after entry.

## Consequences

- The existing `GalleryVisitor.consent` and `consentedAt` fields record the
  combined consent.
- The separate development face-search consent evidence remains scoped to the
  gallery and visitor for notice/version, grant, and withdrawal tracking.
- Gallery access is granted after the single checkbox is accepted.
- Declining the checkbox prevents gallery entry because it is the gallery's
  required terms consent; it does not imply that a selfie was submitted or that
  biometric processing occurred.

This decision supersedes earlier repository wording that required a separate
face-search checkbox for the guest entry flow.
