"use client";

import Image from "next/image";
import { useState } from "react";

export default function GalleryQrCode({ galleryUrl, qrDataUrl, posterUrl }) {
  const [copyState, setCopyState] = useState("idle");
  const [shareState, setShareState] = useState("idle");

  async function sharePoster() {
    setShareState("loading");
    try {
      const response = await fetch(posterUrl, { cache: "no-store" });
      if (!response.ok) throw new Error("Poster could not be generated.");
      const file = new File(
        [await response.blob()],
        "gallery-share-poster.png",
        { type: "image/png" },
      );
      let shared = false;
      if (navigator.canShare?.({ files: [file] }) && navigator.share) {
        try {
          await navigator.share({ files: [file], title: "Gallery photos" });
          shared = true;
          setShareState("shared");
        } catch (error) {
          if (error?.name === "AbortError") {
            setShareState("idle");
            return;
          }
        }
      }
      if (!shared) {
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        setShareState("downloaded");
      }
    } catch (error) {
      setShareState("error");
    }
  }

  async function copyLink() {
    setCopyState("loading");
    try {
      await navigator.clipboard.writeText(galleryUrl);
      setCopyState("success");
    } catch {
      setCopyState("error");
    }
  }

  async function shareLink() {
    try {
      if (navigator.share) {
        await navigator.share({ title: "Private gallery", url: galleryUrl });
      } else {
        await copyLink();
      }
    } catch (error) {
      if (error?.name !== "AbortError") setCopyState("error");
    }
  }

  return (
    <div className="gallery-share-tools">
      <div className="gallery-share-actions">
        <div className="gallery-share-actions-heading">
          <h3>Share Gallery</h3>
          <p>Share this gallery securely with your client.</p>
        </div>
        <div className="gallery-share-buttons">
          <a className="admin-secondary-button" href={`https://wa.me/?text=${encodeURIComponent(galleryUrl)}`} target="_blank" rel="noreferrer"><span aria-hidden="true">◔</span> WhatsApp</a>
          <a className="admin-secondary-button" href={`mailto:?subject=${encodeURIComponent("Private gallery")}&body=${encodeURIComponent(galleryUrl)}`}><span aria-hidden="true">✉</span> Email</a>
          <button className="admin-secondary-button" type="button" onClick={shareLink}><span aria-hidden="true">⌯</span> Share</button>
        </div>
        <div className="gallery-poster-actions">
          <button className="admin-secondary-button" type="button" onClick={sharePoster} disabled={shareState === "loading"}>
            {shareState === "loading" ? "Preparing poster..." : "Share gallery poster"}
          </button>
          <a className="admin-secondary-button" href={posterUrl} download="gallery-share-poster.png">Download share poster</a>
        </div>
        {shareState === "error" && (
          <p role="alert">
            Poster unavailable. Try downloading it or copy the gallery link.
          </p>
        )}
        {shareState === "downloaded" && (
          <p role="status">
            Poster downloaded. You can share the image from your device.
          </p>
        )}
        {shareState === "shared" && <p role="status">Poster shared.</p>}
      </div>
      <div className="gallery-qr-preview">
        <div className="gallery-card-heading">
          <h3>QR Code</h3>
          <p>Scan to open this private gallery.</p>
        </div>
        <Image
          src={qrDataUrl}
          alt="QR code for the private gallery link"
          width={320}
          height={320}
          unoptimized
        />
      </div>
      <div className="gallery-link-panel">
        <div className="gallery-card-heading">
          <h3>Gallery Share Link</h3>
          <p>Share this secure link directly with your clients.</p>
        </div>
        <div className="gallery-private-link">
          <a href={galleryUrl} target="_blank" rel="noreferrer">
            {galleryUrl}
          </a>
          <button className="gallery-copy-icon" type="button" onClick={copyLink} disabled={copyState === "loading"} aria-label="Copy gallery link" title="Copy gallery link">⧉</button>
        </div>
        <div className="gallery-link-actions">
          {copyState === "success" && <p role="status">Gallery link copied.</p>}
          {copyState === "error" && (
            <p role="alert">Could not copy the link. Copy it manually.</p>
          )}
        </div>
      </div>
    </div>
  );
}
