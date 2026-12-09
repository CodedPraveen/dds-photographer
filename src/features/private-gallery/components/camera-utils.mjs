export function getCameraConstraints(facingMode) {
  return {
    audio: false,
    video: {
      facingMode: { ideal: facingMode },
      width: { ideal: 1280 },
      height: { ideal: 1280 },
    },
  };
}

export function canUseInlineCamera({ isSecureContext, mediaDevices } = {}) {
  return Boolean(
    isSecureContext && typeof mediaDevices?.getUserMedia === "function",
  );
}

export function stopMediaStream(stream) {
  if (!stream || typeof stream.getTracks !== "function") return;
  for (const track of stream.getTracks()) track.stop();
}

export function captureVideoFrame(video, canvas, quality = 0.92) {
  if (!video?.videoWidth || !video?.videoHeight)
    return Promise.reject(new Error("Camera preview is not ready yet."));
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error("Camera capture is unavailable."));
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Camera capture failed."))),
      "image/jpeg",
      quality,
    );
  });
}
