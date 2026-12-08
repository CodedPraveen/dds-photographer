# Phase 4 visitor-search prototype progress

Prepared 2026-12-08. **Evaluation Only: an in-process synthetic visitor-flow
prototype. Production Phase 4 remains Not Implemented and disabled.** The owner
explicitly authorized provisional interface work after the privacy specification
identified its screen, copy, inputs and results as unapproved. This artifact is
not a visitor launch or a consent-policy approval.

## Files and architecture

| File | Change |
| --- | --- |
| `phase4_prototype.py` | Internal session/consent state, strict synthetic selfie intake, Phase 3 search orchestration, gallery-scoped image delivery, provisional responsive HTML/CSS/JS |
| `tests/test_phase4_prototype.py` | Consent, UI, upload, ambiguity, withdrawal, expiry, limits, scope and no-match tests |
| `tests/test_phase4_prototype_postgres.py` | Full synthetic portrait indexing, query, matching image, isolation and withdrawal test |
| This document | Scope, decisions, evidence and remaining approvals |

No production UI, Next.js route, gallery authorization, Prisma model, migration,
worker, BullMQ configuration or feature flag was changed. Existing Phase 2 and
3 code was reused without modification. There is no server launcher, public
endpoint, deployment or production session bridge. The ASGI app is constructed
only by a trusted internal evaluator or test harness and rejects non-loopback
peers. The existing Linux isolation check runs at construction and request time.
Trusted test/operator code, not an HTTP request, issues a random session scoped
to a synthetic gallery and pseudonymous synthetic visitor reference, with an
explicit adult-fixture assertion. This is a test assertion, not age or identity
verification. It never consults `GalleryVisitor.consent`.

## Interaction and provisional design

The HTML prototype displays the selected synthetic gallery, a prominent
`NOT APPROVED` warning and an optional face-search explanation before upload.
The opt-in checkbox starts unchecked. Declining leaves the demonstration's
gallery-browsing message available. After opt-in, a synthetic PNG can be
selected. The existing strict PNG parser checks size, format, metadata and
dimensions; the existing YuNet/SFace engine detects faces. A multiple-face
query shows a numbered selection control with no face preselected. The chosen
face is passed explicitly to Phase 3's gallery-scoped search. A single face
needs no selection. No face, corrupt/oversized image, failed detection, quality
failure, missing consent or session, limit exhaustion and database outage have
explicit states. A loading message precedes search. Results show possible
matching synthetic photographs and face counts, with a no-match message,
pagination, search-again, clear and withdrawal controls. Cards are responsive
and controls have labels/focus styles. The interaction avoids a probability or
identity-verification claim. It does not alter the approved production gallery
layout or navigation.

The exact copy, colors, layout, supported format, limits, face-selection UX and
result behavior are **provisional evaluation decisions, NOT APPROVED**. The
prototype cannot link its synthetic session to an actual authorized gallery
visitor or provide ordinary production gallery browsing. It does not prove
that a person has consented or is an adult. The notice does not purport to
satisfy legal requirements. It is deliberately not mounted in Next.js.

## Consent, security and lifecycle

Consent is a separate in-memory state, bound to the synthetic session, gallery,
visitor reference and `synthetic-provisional-v1-NOT-APPROVED` notice version.
Only an explicit `accepted: true` for that exact version enables upload/search.
Minimal in-process audit events record the action, gallery, synthetic reference,
version and UTC time. They contain no image, embedding or contact data and do
not survive process termination. Production audit retention remains undecided.
Withdrawal clears pending image bytes and permitted result-media IDs, stops
future searches and leaves ordinary gallery access outside this prototype
untouched. Clear/search-again remove the same pending data. Session expiry also
clears it. A cleanup method purges expired sessions/pending images and should be
called by an internal harness; there is no production retention worker.

The synthetic selfie lives only in a bounded in-memory bytearray for up to five
minutes so selection/pagination can repeat Phase 3 search. It is overwritten
and released on clear, withdrawal, replacement, expiry or process exit. The
prototype does not write query bytes, face crops, embeddings or result sets to
disk/database. The server keeps only the IDs permitted for synthetic image
delivery until clear, withdrawal or expiry; the browser holds displayed results.
Python/native inference can make transient copies that bytearray
overwrite cannot guarantee erasing. Five minutes and a 15-minute session,
three uploads and five searches are evaluation test limits, **not approved
production retention or abuse-control policy**. Each media response rechecks
the session, consent, previously returned media ID, gallery, current eligible
index job and model. Every response is `no-store`; search results omit Phase 3's
private query checksum and all embeddings. Database errors have generic codes.
No public API or public route was added.

## Test and evidence limits

Host unit tests use synthetic generated PNGs and controlled engine responses.
The isolated PostgreSQL test uses the repository's bundled synthetic portrait,
re-encoded to the strict PNG format, to exercise the real pinned engine,
Phase 2 worker, Phase 3 search and result image delivery together. The test
does not establish recognition accuracy or production authorization. Final
host/Docker counts, compilation and diff results are recorded in the completion
response. No real visitor photograph, public photograph or fabricated approval
record was used.

## Production approvals and Phase 5 handoff

Phase 5 may use the provisional interaction and test cases as review material,
but cannot expose them to visitors. Before production Phase 4, the owner and
privacy/security reviewers must approve the exact notice and consent evidence,
subject/visitor authorization and adult/guardian policy, source and derived-data
retention/deletion including backups, error and false-match messaging, browser
security, gallery grant and media delivery, rate limits, model license,
authorized Phase 1 accuracy/threshold evidence, infrastructure, monitoring and
release verification. The master plan remains BLOCKED/NOT READY.
`FACE_SEARCH_ENABLED=false` remains mandatory.
