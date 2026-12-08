"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import styles from "./PrivateGallery.module.css";

const MAX_SIZE = 10 * 1024 * 1024;

export function FindMyPhotos({ token }) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [error, setError] = useState("");
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState("idle");
  const input = useRef(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function choose(file) {
    setError("");
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > MAX_SIZE || file.size === 0) {
      setError("Choose a JPEG, PNG, or WebP image under 10 MB.");
      return;
    }
    setPreview(URL.createObjectURL(file));
    setSelectedFile(file);
  }

  function remove() {
    setPreview(null);
    setSelectedFile(null);
    if (input.current) input.current.value = "";
  }

  async function submit() {
    setStatus("loading");
    setError("");
    try {
      const consentResponse = await fetch(`/gallery/${encodeURIComponent(token)}/find-my-photos/consent`, { method: "POST" });
      if (!consentResponse.ok) {
        const consentResult = await consentResponse.json().catch(() => ({}));
        throw new Error(consentResult.error || "Face-search consent could not be recorded.");
      }
      const form = new FormData();
      form.append("selfie", selectedFile);
      const response = await fetch(`/gallery/${encodeURIComponent(token)}/find-my-photos`, { method: "POST", body: form });
      const result = await response.json();
      setStatus(response.ok ? "empty" : "disabled");
      if (!response.ok) setError(result.error || "Search unavailable.");
    } catch {
      setStatus("error");
      setError("Could not check search availability.");
    }
  }

  return <section className={styles.findPhotos} aria-labelledby="find-photos-title">
    <div className={styles.findHeader}>
      <div>
        <p className={styles.findEyebrow}>A personal shortcut</p>
        <h2 id="find-photos-title">Find My Photos</h2>
        <p className={styles.findIntro}>A future face-search experience will help you discover photographs from this gallery using a selfie.</p>
      </div>
      <span className={styles.findStatus}>Coming soon</span>
    </div>
    <div className={styles.findNotice} role="status">
      <strong>Face search is not available for this gallery yet.</strong>
      <span>You can still browse the complete private gallery below. No selfie is uploaded or stored.</span>
    </div>
    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={styles.findButton}>
      {open ? "Close details" : "Preview how it will work"}
    </button>
    {open && <div className={styles.findDetails}>
      <ol className={styles.findSteps}>
        <li>Choose a selfie or take one with your camera.</li>
        <li>Review the image and give separate search consent.</li>
        <li>See only current photographs from this gallery.</li>
      </ol>
      <p>Gallery access consent is separate from face-search consent. This preview does not record biometric consent or start a search.</p>
      <label className={styles.consentRow}><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /> I understand that future face search will require separate consent and authorization.</label>
      <label className={styles.uploadButton}>Take a selfie or choose an image
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" capture="user" onChange={(event) => choose(event.target.files?.[0])} />
      </label>
      {error && <p className={styles.findError} role="alert">{error}</p>}
      {preview && <div className={styles.previewCard}><Image src={preview} alt="Selected selfie preview" className={styles.selfiePreview} width={320} height={240} unoptimized /><button type="button" className={styles.textButton} onClick={remove}>Remove or retake</button></div>}
      {preview && consent && <button type="button" className={styles.searchButton} onClick={submit} disabled={status === "loading"}>Request face search</button>}
      {status === "loading" && <p role="status">Checking whether face search is available…</p>}
      {status === "empty" && <p role="status">No search session is available, so no results can be shown.</p>}
      {status === "disabled" && <p className={styles.findError} role="alert">Face search is disabled until the required privacy and production approvals are complete.</p>}
      {status === "error" && <p className={styles.findError} role="alert">We could not check search availability. Please browse the gallery instead.</p>}
      <p className={styles.privacyNote}>Your selected image remains in this browser and is cleared when you remove it or leave the page.</p>
    </div>}
  </section>;
}
