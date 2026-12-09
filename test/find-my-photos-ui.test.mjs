import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  canSubmitSearch,
  getFaceSearchUiError,
  getGalleryMediaUrl,
  validateSelfieFile,
} from "../src/features/private-gallery/components/find-my-photos-ui.mjs";

test("selfie UI validation accepts supported images and rejects invalid input", () => {
  assert.equal(validateSelfieFile({ type: "image/jpeg", size: 100 }), "");
  assert.equal(
    validateSelfieFile({ type: "image/gif", size: 100 }),
    "Choose a JPEG, PNG, or WebP image up to 10 MB.",
  );
  assert.equal(
    validateSelfieFile({ type: "image/png", size: 0 }),
    "Choose a JPEG, PNG, or WebP image up to 10 MB.",
  );
  assert.equal(
    validateSelfieFile(null),
    "Choose a selfie to search this gallery.",
  );
});

test("search UI requires consent, a file, and a non-loading state", () => {
  const selectedFile = { type: "image/jpeg", size: 100 };
  assert.equal(
    canSubmitSearch({
      consentState: "not-granted",
      selectedFile,
      searchStatus: "idle",
    }),
    false,
  );
  assert.equal(
    canSubmitSearch({
      consentState: "withdrawn",
      selectedFile,
      searchStatus: "idle",
    }),
    false,
  );
  assert.equal(
    canSubmitSearch({
      consentState: "consented",
      selectedFile: null,
      searchStatus: "idle",
    }),
    false,
  );
  assert.equal(
    canSubmitSearch({
      consentState: "consented",
      selectedFile,
      searchStatus: "loading",
    }),
    false,
  );
  assert.equal(
    canSubmitSearch({
      consentState: "consented",
      selectedFile,
      searchStatus: "idle",
    }),
    true,
  );
});

test("result media URLs remain scoped to the signed gallery token and media ID", () => {
  assert.equal(
    getGalleryMediaUrl("token/with spaces", "media/one"),
    "/gallery/token%2Fwith%20spaces/media/media%2Fone",
  );
});

test("UI maps authorization, consent, validation, and service failures safely", () => {
  assert.match(getFaceSearchUiError(401), /expired/);
  assert.match(
    getFaceSearchUiError(403, {
      error: "Separate face-search consent is required.",
    }),
    /consent/,
  );
  assert.match(getFaceSearchUiError(422), /valid selfie/);
  assert.match(
    getFaceSearchUiError(422, { code: "selfie_dimensions_exceeded" }),
    /too large to process/,
  );
  assert.match(
    getFaceSearchUiError(422, { code: "no_face" }),
    /No face was detected/,
  );
  assert.match(
    getFaceSearchUiError(422, { code: "single_face_required" }),
    /only one face/,
  );
  assert.match(
    getFaceSearchUiError(503, { code: "face_detector_unavailable" }),
    /face detector/,
  );
  assert.match(
    getFaceSearchUiError(503, { code: "face_search_timeout" }),
    /took too long/,
  );
  assert.match(getFaceSearchUiError(503), /temporarily unavailable/);
  assert.doesNotMatch(
    getFaceSearchUiError(503, { error: "Internal service error" }),
    /Internal/,
  );
});

test("browser UI source contains no Python service secret or secret header", async () => {
  const source = await readFile(
    new URL(
      "../src/features/private-gallery/components/FindMyPhotos.jsx",
      import.meta.url,
    ),
    "utf8",
  );
  assert.equal(source.includes("FACE_SEARCH_SERVICE_SECRET"), false);
  assert.equal(source.includes("X-Dev-Face-Secret"), false);
});

test("Take Selfie falls back to native capture without changing the upload flow", async () => {
  const source = await readFile(
    new URL(
      "../src/features/private-gallery/components/FindMyPhotos.jsx",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(source, /canUseInlineCamera/);
  assert.match(source, /nativeCameraInput\.current\.click\(\)/);
  assert.match(source, /type="file"/);
  assert.match(source, /accept="image\/\*"/);
  assert.match(source, /capture="user"/);
  assert.match(source, /choose\(file\)/);
  assert.match(source, /Camera capture was cancelled/);
});

test("inline camera waits for video readiness and requires photo confirmation", async () => {
  const source = await readFile(
    new URL("../src/features/private-gallery/components/FindMyPhotos.jsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /onLoadedMetadata=\{\(\) => \{/);
  assert.match(source, /disabled=\{controlsBusy \|\| !cameraReady\}/);
  assert.match(source, /Waiting for camera permission/);
  assert.match(source, /Capture Selfie/);
  assert.match(source, /onClick=\{retakePhoto\}/);
  assert.match(source, /onClick=\{useCapturedPhoto\}/);
  assert.match(source, /function useCapturedPhoto\(\) \{[\s\S]*?choose\(capturedFile\)/);
});

test("photo preview and download keep the authorized media flow", async () => {
  const source = await readFile(
    new URL(
      "../src/features/private-gallery/components/FindMyPhotos.jsx",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(source, /role="dialog"/);
  assert.match(source, /event\.key === "Escape"/);
  assert.match(source, /navigateLightbox\(-1\)/);
  assert.match(source, /navigateLightbox\(1\)/);
  assert.match(source, /event\.stopPropagation\(\)/);
  assert.match(source, /credentials: "same-origin"/);
  assert.match(source, /getGalleryMediaUrl\(token, match\.id\)/);
  assert.match(source, /onError=\{\(\) => setLightboxImageState\("error"\)\}/);
});

test("media downloads remain protected by the existing gallery authorization route", async () => {
  const routeSource = await readFile(
    new URL(
      "../src/app/gallery/[token]/media/[mediaId]/route.js",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(routeSource, /resolveGalleryToken\(token\)/);
  assert.match(routeSource, /getAuthorizedGalleryVisitor\(gallery\.id\)/);
  assert.match(routeSource, /getFaceSearchResultGrant/);
  assert.match(routeSource, /downloadFile\(media\.storageKey, media\.storageProvider\)/);
});
