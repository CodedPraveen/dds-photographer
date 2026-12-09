"use client";

import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  X,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import { SUPPORTED_SELFIE_TYPES } from "../server/find-my-photos-contract.mjs";
import {
  canUseInlineCamera,
  captureVideoFrame,
  getCameraConstraints,
  stopMediaStream,
} from "./camera-utils.mjs";
import {
  canSubmitSearch,
  getFaceSearchUiError,
  getGalleryMediaUrl,
  validateSelfieFile,
} from "./find-my-photos-ui.mjs";
import {
  getAdjacentMatchIndex,
  getDownloadFilename,
} from "./photo-results-ui.mjs";
import styles from "./PrivateGallery.module.css";
import { ProtectedMediaImage } from "./ProtectedMediaImage";

function routeUrl(token, suffix = "") {
  return `/gallery/${encodeURIComponent(token)}/find-my-photos${suffix}`;
}

function getCameraErrorMessage(error) {
  const name = error?.name;
  if (name === "NotAllowedError" || name === "PermissionDeniedError")
    return "Camera permission was denied. Allow camera access or choose a photo instead.";
  if (name === "NotFoundError" || name === "DevicesNotFoundError")
    return "No camera was found on this device. Choose a photo instead.";
  if (name === "NotReadableError" || name === "TrackStartError")
    return "The camera is busy or unavailable. Close other camera apps and try again.";
  return "The camera could not be opened. Choose a photo instead.";
}

export function FindMyPhotos({ token }) {
  const [consentState, setConsentState] = useState("not-granted");
  const [consentAcknowledged, setConsentAcknowledged] = useState(false);
  const [consentStatus, setConsentStatus] = useState("idle");
  const [preview, setPreview] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [matches, setMatches] = useState([]);
  const [searchStatus, setSearchStatus] = useState("idle");
  const [error, setError] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStatus, setCameraStatus] = useState("idle");
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraStream, setCameraStream] = useState(null);
  const [cameraFacingMode, setCameraFacingMode] = useState("user");
  const [cameraError, setCameraError] = useState("");
  const [nativeCaptureNotice, setNativeCaptureNotice] = useState(false);
  const [capturedFile, setCapturedFile] = useState(null);
  const [capturedPreview, setCapturedPreview] = useState(null);
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const [lightboxImageState, setLightboxImageState] = useState("loading");
  const [downloadState, setDownloadState] = useState({ key: null, error: "" });
  const videoRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const cameraRequestRef = useRef(0);
  const nativeCameraInput = useRef(null);
  const galleryInput = useRef(null);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
      if (capturedPreview) URL.revokeObjectURL(capturedPreview);
    },
    [preview, capturedPreview],
  );

  useEffect(
    () => () => stopMediaStream(cameraStreamRef.current),
    [],
  );

  useEffect(() => {
    if (lightboxIndex === null) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleLightboxKeyDown(event) {
      if (event.key === "Escape") {
        setLightboxIndex(null);
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        const direction = event.key === "ArrowLeft" ? -1 : 1;
        const next = getAdjacentMatchIndex(
          lightboxIndex,
          matches.length,
          direction,
        );
        if (next !== null) {
          setLightboxImageState("loading");
          setLightboxIndex(next);
        }
      }
    }
    document.addEventListener("keydown", handleLightboxKeyDown);
    return () => {
      document.removeEventListener("keydown", handleLightboxKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [lightboxIndex, matches.length]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !cameraStream) return undefined;
    video.srcObject = cameraStream;
    video.play().catch(() => {
      setCameraReady(false);
      setCameraError("The camera preview could not start. Close the camera and try again.");
    });
    return () => {
      if (video.srcObject === cameraStream) video.srcObject = null;
    };
  }, [cameraStream]);

  function stopCamera() {
    cameraRequestRef.current += 1;
    stopMediaStream(cameraStreamRef.current);
    cameraStreamRef.current = null;
    setCameraStream(null);
    setCameraOpen(false);
    setCameraReady(false);
    setCameraStatus("idle");
  }

  async function openCamera(mode = cameraFacingMode) {
    const requestId = ++cameraRequestRef.current;
    stopMediaStream(cameraStreamRef.current);
    cameraStreamRef.current = null;
    setCameraStream(null);
    setCameraReady(false);
    setCameraError("");
    setNativeCaptureNotice(false);
    if (
      !canUseInlineCamera({
        isSecureContext: window.isSecureContext,
        mediaDevices: navigator.mediaDevices,
      })
    ) {
      if (!nativeCameraInput.current) {
        setCameraError("Camera capture is unavailable. Choose a photo instead.");
        return;
      }
      setCameraStatus("idle");
      setNativeCaptureNotice(true);
      nativeCameraInput.current.value = "";
      nativeCameraInput.current.click();
      return;
    }
    setCameraOpen(true);
    setCameraStatus("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        getCameraConstraints(mode),
      );
      if (requestId !== cameraRequestRef.current) {
        stopMediaStream(stream);
        return;
      }
      cameraStreamRef.current = stream;
      setCameraFacingMode(mode);
      setCameraStream(stream);
      setCameraStatus("starting");
    } catch (cameraStartError) {
      if (requestId !== cameraRequestRef.current) return;
      setCameraError(getCameraErrorMessage(cameraStartError));
      setCameraOpen(false);
      setCameraStatus("idle");
    }
  }

  async function switchCamera() {
    if (controlsBusy) return;
    await openCamera(cameraFacingMode === "user" ? "environment" : "user");
  }

  function clearCapturedPreview() {
    if (capturedPreview) URL.revokeObjectURL(capturedPreview);
    setCapturedPreview(null);
    setCapturedFile(null);
  }

  async function capturePhoto() {
    if (!cameraReady) return;
    try {
      const canvas = document.createElement("canvas");
      const blob = await captureVideoFrame(videoRef.current, canvas);
      const file = new File([blob], "camera-selfie.jpg", {
        type: "image/jpeg",
        lastModified: Date.now(),
      });
      clearCapturedPreview();
      setCapturedFile(file);
      setCapturedPreview(URL.createObjectURL(file));
      stopCamera();
      setCameraError("");
    } catch (captureError) {
      setCameraError(captureError.message || "The camera capture failed. Try again.");
    }
  }

  function handleNativeCameraChange(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      setCameraError("Camera capture was cancelled. Try again or choose a photo instead.");
      return;
    }
    choose(file);
  }

  function useCapturedPhoto() {
    if (!capturedFile) return;
    choose(capturedFile);
    clearCapturedPreview();
  }

  function retakePhoto() {
    clearCapturedPreview();
    openCamera(cameraFacingMode);
  }

  function clearSelectedFile() {
    if (preview) URL.revokeObjectURL(preview);
    clearCapturedPreview();
    stopCamera();
    setLightboxIndex(null);
    setPreview(null);
    setSelectedFile(null);
    setMatches([]);
    setSearchStatus("idle");
    if (galleryInput.current) galleryInput.current.value = "";
  }

  function openLightbox(index) {
    if (!matches[index]) return;
    setLightboxImageState("loading");
    setDownloadState({ key: null, error: "" });
    setLightboxIndex(index);
  }

  function closeLightbox() {
    setLightboxIndex(null);
    setLightboxImageState("loading");
  }

  function navigateLightbox(direction) {
    const next = getAdjacentMatchIndex(lightboxIndex, matches.length, direction);
    if (next === null) return;
    setLightboxImageState("loading");
    setLightboxIndex(next);
  }

  async function downloadMatch(match, index) {
    if (!match?.id) return;
    const key = match.id;
    setDownloadState({ key, error: "" });
    try {
      const response = await fetch(getGalleryMediaUrl(token, match.id), {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("download failed");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = getDownloadFilename(index, response.headers.get("content-type") || "image/jpeg");
      link.click();
      URL.revokeObjectURL(objectUrl);
      setDownloadState({ key: null, error: "" });
    } catch {
      setDownloadState({ key: null, error: "This photo could not be downloaded. Please try again." });
    }
  }

  function choose(file) {
    const validationError = validateSelfieFile(file);
    setError(validationError);
    setMatches([]);
    setSearchStatus("idle");
    if (validationError) {
      clearSelectedFile();
      return;
    }

    if (preview) URL.revokeObjectURL(preview);
    stopCamera();
    clearCapturedPreview();
    setPreview(URL.createObjectURL(file));
    setSelectedFile(file);
  }

  async function grantConsent() {
    if (!consentAcknowledged || consentStatus === "loading") return;
    setConsentStatus("loading");
    setError("");
    try {
      const response = await fetch(routeUrl(token, "/consent"), {
        method: "POST",
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(getFaceSearchUiError(response.status, body));
      setConsentState("consented");
      setConsentAcknowledged(false);
      setConsentStatus("idle");
    } catch (grantError) {
      setConsentStatus("error");
      setError(
        grantError.message || "Face-search consent could not be recorded.",
      );
    }
  }

  async function withdrawConsent() {
    if (consentStatus === "loading" || searchStatus === "loading") return;
    setConsentStatus("loading");
    setError("");
    try {
      const response = await fetch(routeUrl(token, "/consent/withdraw"), {
        method: "POST",
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(getFaceSearchUiError(response.status, body));
      setConsentState("withdrawn");
      setConsentAcknowledged(false);
      setConsentStatus("idle");
      clearSelectedFile();
    } catch (withdrawError) {
      setConsentStatus("error");
      setError(
        withdrawError.message || "Face-search consent could not be withdrawn.",
      );
    }
  }

  async function submitSearch() {
    const validationError = validateSelfieFile(selectedFile);
    if (consentState !== "consented") {
      setError("Grant face-search consent before submitting a selfie.");
      return;
    }
    if (
      validationError ||
      !canSubmitSearch({ consentState, selectedFile, searchStatus })
    ) {
      setError(validationError);
      return;
    }

    setSearchStatus("loading");
    setError("");
    try {
      const form = new FormData();
      form.append("selfie", selectedFile);
      const response = await fetch(routeUrl(token), {
        method: "POST",
        body: form,
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (
          response.status === 403 &&
          body?.code === "face_search_consent_required"
        ) {
          setConsentState("withdrawn");
          clearSelectedFile();
        }
        throw new Error(getFaceSearchUiError(response.status, body));
      }
      const safeMatches = Array.isArray(body.matches)
        ? body.matches.filter((match) => typeof match?.id === "string")
        : [];
      setMatches(safeMatches);
      setSearchStatus(safeMatches.length ? "success" : "empty");
    } catch (searchError) {
      setSearchStatus("error");
      setError(searchError.message || "Face search failed. Please try again.");
    }
  }

  const isUpdatingConsent = consentStatus === "loading";
  const isSearching = searchStatus === "loading";
  const controlsBusy = isUpdatingConsent || isSearching;
  const consentLabel =
    consentState === "consented"
      ? "Consent active"
      : consentState === "withdrawn"
        ? "Consent withdrawn"
        : "Consent required";

  return (
    <section className={styles.findPhotos} aria-labelledby="find-photos-title">
      <div className={styles.findHeader}>
        <div>
          <p className={styles.findEyebrow}>A personal shortcut</p>
          <h2 id="find-photos-title">Find My Photos</h2>
          <p className={styles.findIntro}>
            Search this private gallery with a selfie. Your image is sent by the
            gallery server to the authorized development face-search service
            only after you opt in and submit a search.
          </p>
        </div>
        <span className={styles.findStatus} data-state={consentState}>
          {consentLabel}
        </span>
      </div>

      <div className={styles.findNotice} role="status" aria-live="polite">
        <strong>
          Face search is optional and separate from gallery access.
        </strong>
        <span>
          Declining or withdrawing consent does not affect your ability to
          browse this gallery. Production face search remains disabled.
        </span>
      </div>

      <div className={styles.findDetails}>
        {consentState === "consented" ? (
          <div className={styles.consentState}>
            <p>
              <strong>Face-search consent is active.</strong> You can search
              this gallery with a selfie.
            </p>
            <button
              type="button"
              className={styles.withdrawAction}
              onClick={withdrawConsent}
              aria-busy={isUpdatingConsent}
              disabled={controlsBusy}
            >
              {isUpdatingConsent
                ? "Withdrawing consent…"
                : "Withdraw face-search consent"}
            </button>
          </div>
        ) : (
          <div className={styles.consentPanel}>
            <p>
              <strong>
                {consentState === "withdrawn"
                  ? "Face-search consent is withdrawn."
                  : "Grant separate face-search consent to continue."}
              </strong>
            </p>
            <p className={styles.consentCopy}>
              This permits the service to compare your submitted selfie with
              indexed photographs in this gallery. It does not grant access to
              another gallery, and it does not change your gallery-entry
              consent.
            </p>
            <label className={styles.consentRow}>
              <input
                type="checkbox"
                checked={consentAcknowledged}
                onChange={(event) =>
                  setConsentAcknowledged(event.target.checked)
                }
                disabled={isUpdatingConsent}
              />
              <span>
                I agree to this separate face-search processing for this
                gallery.
              </span>
            </label>
            <button
              type="button"
              className={styles.primaryAction}
              onClick={grantConsent}
              aria-busy={isUpdatingConsent}
              disabled={!consentAcknowledged || controlsBusy}
            >
              {isUpdatingConsent
                ? "Recording consent…"
                : "Grant face-search consent"}
            </button>
          </div>
        )}

        {consentState === "consented" && (
          <div className={styles.searchPanel}>

            <div className={styles.selfieActions}>
              <button
                type="button"
                className={styles.secondaryAction}
                onClick={() => openCamera()}
                disabled={controlsBusy || cameraOpen}
              >
                Take Selfie
              </button>

              <input
                ref={nativeCameraInput}
                className={styles.nativeCameraInput}
                type="file"
                accept="image/*"
                capture="user"
                disabled={controlsBusy}
                onChange={handleNativeCameraChange}
                onCancel={() =>
                  setCameraError(
                    "Camera capture was cancelled. Try again or choose a photo instead.",
                  )
                }
                aria-label="Take a selfie with the device camera"
              />

              <label className={styles.filePicker}>
                Choose a photo
                <input
                  ref={galleryInput}
                  className={styles.fileInput}
                  type="file"
                  accept={SUPPORTED_SELFIE_TYPES.join(",")}
                  disabled={controlsBusy}
                  onChange={(event) => {
                    setNativeCaptureNotice(false);
                    choose(event.target.files?.[0]);
                  }}
                />
              </label>
            </div>

            {nativeCaptureNotice && (
              <p className={styles.findStatusMessage} role="status">
                This connection uses your device camera or photo picker. Capture a selfie there, then confirm it here before searching.
              </p>
            )}

            {(cameraOpen || capturedPreview) && (
              <div className={styles.cameraPanel} aria-label="Selfie camera">
                <div className={styles.cameraStage}>
                  {cameraOpen && (
                    <video
                      ref={videoRef}
                      className={styles.cameraPreview}
                      autoPlay
                      playsInline
                      muted
                      onLoadedMetadata={() => {
                        setCameraReady(true);
                        setCameraStatus("ready");
                      }}
                      aria-label="Live selfie camera preview"
                    />
                  )}
                  {capturedPreview && (
                    <Image
                      src={capturedPreview}
                      alt="Captured selfie preview"
                      className={styles.cameraPreview}
                      width={480}
                      height={640}
                      unoptimized
                    />
                  )}
                  {cameraOpen && cameraStatus !== "ready" && (
                    <p className={styles.cameraStageMessage} role="status">
                      {cameraStatus === "requesting" ? "Waiting for camera permission…" : "Starting camera…"}
                    </p>
                  )}
                </div>
                {cameraOpen ? <div className={styles.cameraControls}>
                  <button
                    type="button"
                    className={styles.secondaryAction}
                    onClick={switchCamera}
                    disabled={controlsBusy || cameraStatus !== "ready"}
                  >
                    Switch Camera
                  </button>
                  <button
                    type="button"
                    className={`${styles.primaryAction} ${styles.cameraCaptureAction}`}
                    onClick={capturePhoto}
                    disabled={controlsBusy || !cameraReady}
                  >
                    Capture Selfie
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryAction}
                    onClick={stopCamera}
                    disabled={controlsBusy}
                  >
                    Close Camera
                  </button>
                </div> : <div className={styles.cameraControls}>
                  <button type="button" className={styles.secondaryAction} onClick={retakePhoto} disabled={controlsBusy}>Retake</button>
                  <button type="button" className={styles.primaryAction} onClick={useCapturedPhoto} disabled={controlsBusy}>Use Photo</button>
                </div>}
              </div>
            )}

            {cameraError && (
              <p className={styles.findError} role="alert">
                {cameraError}
              </p>
            )}

            {preview && (
              <div className={styles.previewCard}>
                <Image
                  src={preview}
                  alt="Selected selfie preview"
                  className={styles.selfiePreview}
                  width={320}
                  height={240}
                  unoptimized
                />
                <button
                  type="button"
                  className={styles.secondaryAction}
                  onClick={clearSelectedFile}
                  disabled={controlsBusy}
                >
                  Remove selfie
                </button>
              </div>
            )}
            <button
              type="button"
              className={styles.primaryAction}
              onClick={submitSearch}
              aria-busy={isSearching}
              disabled={!selectedFile || controlsBusy}
            >
              {isSearching ? "Finding your photos…" : "Find my photos"}
            </button>
            {isSearching && (
              <p className={styles.findStatusMessage} role="status">
                Comparing your selfie with indexed photos in this gallery…
              </p>
            )}
          </div>
        )}

        {error && (
          <p className={styles.findError} role="alert">
            {error}
          </p>
        )}
        {searchStatus === "empty" && (
          <p className={styles.findStatusMessage} role="status">
            No matching photographs were found in this gallery.
          </p>
        )}
        {searchStatus === "success" && (
          <section
            className={styles.findResults}
            aria-labelledby="find-results-title"
          >
            <div className={styles.resultsHeader}>
              <h3 id="find-results-title">Your matching photos</h3>
              <span>
                {matches.length} {matches.length === 1 ? "photo" : "photos"}
              </span>
            </div>
            <div className={styles.resultsGrid}>
              {matches.map((match, index) => (
                <figure className={styles.resultItem} key={match.id}>
                  <button
                    type="button"
                    className={styles.resultPreviewButton}
                    onClick={() => openLightbox(index)}
                    aria-label={`Open photo ${index + 1} in preview`}
                  >
                    <ProtectedMediaImage
                      src={getGalleryMediaUrl(token, match.id, "thumbnail")}
                      alt={match.altText || "Matched gallery photograph"}
                      fill
                      decoding="async"
                      sizes="(min-width: 768px) 33vw, 100vw"
                      unoptimized
                    />
                    <span className={styles.resultPreviewIcon} aria-hidden="true">
                      <Eye size={18} strokeWidth={2} />
                    </span>
                  </button>
                  <button
                    type="button"
                    className={styles.resultDownloadButton}
                    onClick={(event) => {
                      event.stopPropagation();
                      downloadMatch(match, index);
                    }}
                    disabled={downloadState.key === match.id}
                    aria-label={`Download photo ${index + 1}`}
                    aria-busy={downloadState.key === match.id}
                  >
                    <Download size={18} strokeWidth={2} aria-hidden="true" />
                  </button>
                </figure>
              ))}
            </div>
            {downloadState.error && (
              <p className={styles.findError} role="alert">
                {downloadState.error}
              </p>
            )}
          </section>
        )}
        <p className={styles.privacyNote}>
          Your selected selfie remains in this browser until you remove it or
          leave the page. The gallery server never sends Python service
          credentials to the browser.
        </p>
      </div>
      {lightboxIndex !== null && matches[lightboxIndex] && (
        <div
          className={styles.lightboxBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label="Photo preview"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeLightbox();
          }}
        >
          <div className={styles.lightboxPanel}>
            <div className={styles.lightboxToolbar}>
              <button
                type="button"
                className={styles.lightboxButton}
                onClick={closeLightbox}
                aria-label="Close photo preview"
              >
                <X size={20} strokeWidth={2} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={styles.lightboxButton}
                onClick={() => downloadMatch(matches[lightboxIndex], lightboxIndex)}
                disabled={downloadState.key === matches[lightboxIndex].id}
                aria-label="Download selected photo"
              >
                <Download size={18} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
            {downloadState.error && (
              <p className={styles.lightboxMessage} role="alert">
                {downloadState.error}
              </p>
            )}
            <div className={styles.lightboxImageFrame}>
              {lightboxImageState === "loading" && (
                <p className={styles.lightboxMessage} role="status">Loading photo…</p>
              )}
              {lightboxImageState === "error" ? (
                <p className={styles.lightboxMessage} role="alert">
                  This photo could not be loaded.
                </p>
              ) : (
                <Image
                  src={getGalleryMediaUrl(token, matches[lightboxIndex].id, "original")}
                  alt={matches[lightboxIndex].altText || "Matched gallery photograph"}
                  fill
                  sizes="100vw"
                  className={styles.lightboxImage}
                  unoptimized
                  onLoad={() => setLightboxImageState("ready")}
                  onError={() => setLightboxImageState("error")}
                />
              )}
            </div>
            <div className={styles.lightboxNavigation}>
              <button
                type="button"
                className={styles.lightboxButton}
                onClick={() => navigateLightbox(-1)}
                disabled={lightboxIndex === 0}
                aria-label="Previous photo"
              >
                <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" />
                Previous
              </button>
              <span>{lightboxIndex + 1} / {matches.length}</span>
              <button
                type="button"
                className={styles.lightboxButton}
                onClick={() => navigateLightbox(1)}
                disabled={lightboxIndex === matches.length - 1}
                aria-label="Next photo"
              >
                Next
                <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
