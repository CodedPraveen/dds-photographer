"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import styles from "./PrivateGallery.module.css";

const MAX_SIZE = 10 * 1024 * 1024;

export function FindMyPhotos({ token }) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(null);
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
  }

  function remove() {
    setPreview(null);
    if (input.current) input.current.value = "";
  }

  async function submit() {
    setStatus("loading");
    setError("");
    try {
      const response = await fetch(`/gallery/${encodeURIComponent(token)}/find-my-photos`, { method: "POST" });
      const result = await response.json();
      setStatus(response.ok ? "empty" : "disabled");
      if (!response.ok) setError(result.error || "Search unavailable.");
    } catch {
      setStatus("error");
      setError("Could not check search availability.");
    }
  }

  return <section className={styles.findPhotos} aria-labelledby="find-photos-title">
    <h2 id="find-photos-title">Find My Photos</h2>
    <p>Face search is currently unavailable. You can browse every photo in this private gallery below.</p>
    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={styles.findButton}>
      {open ? "Close search information" : "Learn about Find My Photos"}
    </button>
    {open && <div className={styles.findDetails}>
      <p>Gallery access does not grant permission for face search or for indexing anyone pictured. Separate search consent and photographed subject authorization are required.</p>
      <label><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /> I understand that a future search will require separate consent and authorization.</label>
      <p>This acknowledgement is local to this page and does not submit or record biometric consent.</p>
      <label className={styles.findButton}>Choose a selfie for local preview
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" capture="user" onChange={(event) => choose(event.target.files?.[0])} />
      </label>
      {error && <p role="alert">{error}</p>}
      {preview && <div><Image src={preview} alt="Selected selfie preview" className={styles.selfiePreview} width={320} height={240} unoptimized /><button type="button" onClick={remove}>Remove or retake</button></div>}
      {preview && consent && <button type="button" onClick={submit} disabled={status === "loading"}>Check search availability</button>}
      {status === "loading" && <p role="status">Checking availability…</p>}
      {status === "empty" && <p role="status">No results are available.</p>}
      <p role="status">Selfie matching is disabled. Your selected image stays in this browser and is not uploaded.</p>
    </div>}
  </section>;
}
