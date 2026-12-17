"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";

import { getNetworkErrorMessage } from "@/lib/network-error";

import styles from "./StorefrontManager.module.css";

const groups = [
  { section: "HERO", heading: "Hero", hint: "5–15 landscape photos, at least 2000 px", slots: Array.from({ length: 15 }, (_, index) => ({ key: `hero-${index + 1}`, label: `Hero photo ${index + 1}` })) },
  { section: "ABOUT", heading: "About", hint: "Portrait, at least 2000 px", slots: [{ key: "about-portrait", label: "Photographer portrait" }] },
  { section: "PORTFOLIO", heading: "Collection", hint: "At least 2000 px on the long edge", slots: Array.from({ length: 20 }, (_, index) => ({ key: `portfolio-${index + 1}`, label: `Collection photo ${index + 1}` })) },
  { section: "SERVICE", heading: "Services", hint: "Landscape, at least 2000 px", slots: [
    { key: "service-wedding", label: "Wedding Photography" },
    { key: "service-portrait", label: "Portrait Photography" },
    { key: "service-event", label: "Event Photography" },
    { key: "service-commercial", label: "Commercial Photography" },
  ] },
];

function imageUrl(image) {
  return `/api/admin/storefront/${image.id}/media?v=${new Date(image.updatedAt).getTime()}`;
}

function SlotCard({ group, slot, image, onUpload, onPatch, onRemove, onMove, busy, progress }) {
  const inputRef = useRef(null);
  const [altText, setAltText] = useState(image?.altText || "");
  const hasImage = Boolean(image);
  return (
    <article className={`admin-card ${styles.card}`}>
      <div className={styles.preview}>
        {hasImage ? <Image alt={image.altText} className={styles.photo} fill sizes="(max-width: 700px) 90vw, 320px" src={imageUrl(image)} unoptimized /> : <span className={styles.placeholder}>Using placeholder</span>}
      </div>
      <div className={styles.cardBody}>
        <h3>{slot.label}</h3>
        <p className={styles.hint}>{group.hint}. JPG, PNG or WebP, up to 15 MB.</p>
        <label className={styles.field} htmlFor={`alt-${slot.key}`}>Image description <span className={styles.hint}>Describe what the photo shows for people using screen readers.</span></label>
        <input id={`alt-${slot.key}`} className={styles.input} maxLength={500} onChange={(event) => setAltText(event.target.value)} placeholder="For example: Couple walking outdoors" value={altText} />
        <div className={styles.actions}>
          <input accept="image/jpeg,image/png,image/webp" className={styles.fileInput} onChange={(event) => { const file = event.target.files?.[0]; if (file) onUpload(group.section, slot, file, altText); event.target.value = ""; }} ref={inputRef} tabIndex={-1} type="file" />
          <button disabled={busy} onClick={() => inputRef.current?.click()} type="button">{hasImage ? "Replace" : "Upload"}</button>
          {hasImage && <button disabled={busy || altText.trim() === image.altText} onClick={() => onPatch(image.id, { altText: altText.trim() })} type="button">Save description</button>}
          {hasImage && <button disabled={busy} onClick={() => onRemove(image.id)} type="button">Remove</button>}
        </div>
        {(group.section === "PORTFOLIO" || group.section === "HERO") && hasImage && <div className={styles.actions}>
          <button disabled={busy} onClick={() => onMove(image, -1)} type="button">Move up</button>
          <button disabled={busy} onClick={() => onMove(image, 1)} type="button">Move down</button>
          <button disabled={busy} onClick={() => onPatch(image.id, { isActive: !image.isActive })} type="button">{image.isActive ? "Hide" : "Show"}</button>
          {!image.isActive && <span className={styles.hint}>Hidden from the site</span>}
        </div>}
        {progress !== undefined && <p role="status">Uploading: {progress}%</p>}
      </div>
    </article>
  );
}

export function StorefrontManager({ initialImages, unavailable }) {
  const [images, setImages] = useState(initialImages);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({});
  const [message, setMessage] = useState(unavailable ? "Images could not be loaded. Check the database and refresh." : "");
  const [error, setError] = useState(unavailable);

  async function refresh() {
    const response = await fetch("/api/admin/storefront", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Images could not be refreshed.");
    setImages(data.images);
  }

  async function mutate(method, body) {
    setBusy(true); setMessage(""); setError(false);
    try {
      const response = await fetch("/api/admin/storefront", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Changes could not be saved.");
      await refresh();
      setMessage("Saved");
    } catch (cause) { setError(true); setMessage(getNetworkErrorMessage(cause, "Changes could not be saved.")); }
    finally { setBusy(false); }
  }

  function upload(section, slot, file, altText) {
    if (!altText.trim()) { setError(true); setMessage(`Add an image description for ${slot.label} before uploading.`); return; }
    setBusy(true); setMessage(""); setError(false);
    setProgress((current) => ({ ...current, [slot.key]: 0 }));
    const form = new FormData();
    form.set("section", section); form.set("slotKey", slot.key); form.set("title", slot.label); form.set("altText", altText.trim()); form.set("image", file);
    const request = new XMLHttpRequest();
    request.open("POST", "/api/admin/storefront");
    request.upload.onprogress = (event) => { if (event.lengthComputable) setProgress((current) => ({ ...current, [slot.key]: Math.round(event.loaded / event.total * 100) })); };
    request.onload = async () => {
      try {
        const data = JSON.parse(request.responseText);
        if (request.status < 200 || request.status >= 300) throw new Error(data.error || "Upload failed.");
        await refresh(); setMessage("Saved");
      } catch (cause) { setError(true); setMessage(getNetworkErrorMessage(cause, "Upload failed.")); }
      finally { setBusy(false); setProgress((current) => { const next = { ...current }; delete next[slot.key]; return next; }); }
    };
    request.onerror = () => { setError(true); setMessage(getNetworkErrorMessage(new TypeError("Network request failed"), "Upload failed.")); setBusy(false); setProgress((current) => { const next = { ...current }; delete next[slot.key]; return next; }); };
    request.send(form);
  }

  async function move(image, direction) {
    const ordered = images.filter((item) => item.section === image.section).sort((a, b) => a.sortOrder - b.sortOrder);
    const index = ordered.findIndex((item) => item.id === image.id);
    const other = ordered[index + direction];
    if (!other) return;
    setBusy(true); setMessage(""); setError(false);
    try {
      for (const [id, sortOrder] of [[image.id, other.sortOrder], [other.id, image.sortOrder]]) {
        const response = await fetch("/api/admin/storefront", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, sortOrder }) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Order could not be saved.");
      }
      await refresh(); setMessage("Saved");
    } catch (cause) { setError(true); setMessage(getNetworkErrorMessage(cause, "Order could not be saved.")); }
    finally { setBusy(false); }
  }

  return <div className="admin-page">
    <header className="admin-page-header"><div><h1>Storefront</h1><p>Choose the photos shown on your public homepage.</p></div><Link className={styles.liveLink} href="/" target="_blank">View live site ↗</Link></header>
    {message && <p aria-live="polite" className={`${styles.message} ${error ? styles.error : ""}`}>{message}</p>}
    {groups.map((group) => <section aria-labelledby={`section-${group.section}`} className={styles.group} key={group.section}>
      <div className={styles.groupHeading}><h2 id={`section-${group.section}`}>{group.heading}</h2><p>{group.section === "PORTFOLIO" ? "Move uploaded photos to change their order. Hidden photos use the placeholder on the homepage." : "Empty slots use the current placeholder image."}</p></div>
      <div className={styles.grid}>{group.slots.map((slot) => { const image = images.find((entry) => entry.section === group.section && entry.slotKey === slot.key); return <SlotCard busy={busy} group={group} image={image} key={`${slot.key}:${image?.updatedAt || ""}`} onMove={move} onPatch={(id, changes) => mutate("PATCH", { id, ...changes })} onRemove={(id) => mutate("DELETE", { id })} onUpload={upload} progress={progress[slot.key]} slot={slot} />; })}</div>
    </section>)}
  </div>;
}
