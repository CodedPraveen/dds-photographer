# Photo indexing adapter boundary

Status: **PLANNED / DISABLED**.

The current upload route creates `GalleryMedia` directly and the current delete
route removes media/storage. It does not safely publish a versioned lifecycle
event. The adapter in `src/features/private-gallery/server/photo-indexing-boundary.mjs`
therefore validates a future event contract only and always returns disabled.

Future events must carry a gallery-scoped media reference, an explicit media
revision/version, a lifecycle type (`created`, `replaced`, or `deleted`), and a
stable idempotency key. Replacement and deletion consumers must re-check current
gallery/media ownership and revision state before any work. Duplicate keys must
be harmless, stale revisions must not overwrite newer state, and deletion must
prevent new indexing work. No queue, worker, face detection, embedding, or
biometric persistence is connected by this boundary.

Gallery-entry consent is not indexing authorization. A separately approved,
affirmative face-search authorization model is still required before this
boundary can be enabled.
