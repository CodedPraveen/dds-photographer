"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import { SUPPORTED_SELFIE_TYPES } from "../server/find-my-photos-contract.mjs";
import {
  canSubmitSearch,
  getFaceSearchUiError,
  getGalleryMediaUrl,
  validateSelfieFile,
} from "./find-my-photos-ui.mjs";
import styles from "./PrivateGallery.module.css";

function routeUrl(token, suffix = "") {
  return `/gallery/${encodeURIComponent(token)}/find-my-photos${suffix}`;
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
  const cameraInput = useRef(null);
  const galleryInput = useRef(null);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  function clearSelectedFile() {
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    setSelectedFile(null);
    setMatches([]);
    setSearchStatus("idle");
    if (cameraInput.current) cameraInput.current.value = "";
    if (galleryInput.current) galleryInput.current.value = "";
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
              <label className={styles.filePicker}>
                Take a selfie
                <input
                  ref={cameraInput}
                  className={styles.fileInput}
                  type="file"
                  accept={SUPPORTED_SELFIE_TYPES.join(",")}
                  capture="user"
                  disabled={controlsBusy}
                  onChange={(event) => choose(event.target.files?.[0])}
                />
              </label>

              <label className={styles.filePicker}>
                Choose a photo
                <input
                  ref={galleryInput}
                  className={styles.fileInput}
                  type="file"
                  accept={SUPPORTED_SELFIE_TYPES.join(",")}
                  disabled={controlsBusy}
                  onChange={(event) => choose(event.target.files?.[0])}
                />
              </label>
            </div>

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
              {matches.map((match) => (
                <figure className={styles.resultItem} key={match.id}>
                  <Image
                    src={getGalleryMediaUrl(token, match.id)}
                    alt={match.altText || "Matched gallery photograph"}
                    fill
                    sizes="(min-width: 768px) 33vw, 100vw"
                    unoptimized
                  />
                </figure>
              ))}
            </div>
          </section>
        )}
        <p className={styles.privacyNote}>
          Your selected selfie remains in this browser until you remove it or
          leave the page. The gallery server never sends Python service
          credentials to the browser.
        </p>
      </div>
    </section>
  );
}
