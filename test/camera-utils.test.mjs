import assert from "node:assert/strict";
import test from "node:test";

import {
  canUseInlineCamera,
  captureVideoFrame,
  getCameraConstraints,
  stopMediaStream,
} from "../src/features/private-gallery/components/camera-utils.mjs";

test("inline camera requires a secure context and getUserMedia", () => {
  const getUserMedia = () => undefined;
  assert.equal(
    canUseInlineCamera({ isSecureContext: true, mediaDevices: { getUserMedia } }),
    true,
  );
  assert.equal(
    canUseInlineCamera({ isSecureContext: false, mediaDevices: { getUserMedia } }),
    false,
  );
  assert.equal(canUseInlineCamera({ isSecureContext: true, mediaDevices: {} }), false);
});

test("camera constraints default to the requested facing mode without audio", () => {
  assert.deepEqual(getCameraConstraints("user"), {
    audio: false,
    video: {
      facingMode: { ideal: "user" },
      width: { ideal: 1280 },
      height: { ideal: 1280 },
    },
  });
  assert.equal(getCameraConstraints("environment").video.facingMode.ideal, "environment");
});

test("camera streams stop every track", () => {
  const stopped = [];
  stopMediaStream({
    getTracks: () => [{ stop: () => stopped.push(1) }, { stop: () => stopped.push(2) }],
  });
  assert.deepEqual(stopped, [1, 2]);
});

test("captureVideoFrame creates one JPEG blob from the video frame", async () => {
  const calls = [];
  const canvas = {
    getContext: () => ({ drawImage: (...args) => calls.push(args) }),
    toBlob: (callback, type, quality) => {
      calls.push([type, quality]);
      callback({ type, size: 10 });
    },
  };
  const blob = await captureVideoFrame({ videoWidth: 640, videoHeight: 480 }, canvas);
  assert.equal(blob.type, "image/jpeg");
  assert.equal(canvas.width, 640);
  assert.equal(canvas.height, 480);
  assert.equal(calls[0].length, 5);
  assert.deepEqual(calls[1], ["image/jpeg", 0.92]);
});
