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

  return (
    <div className="gallery-share-tools">
      <div>
        <button
          className="admin-primary-button"
          type="button"
          onClick={sharePoster}
          disabled={shareState === "loading"}
        >
          {shareState === "loading" ? "Preparing poster..." : "Share Gallery"}
        </button>
        <a
          className="admin-secondary-button"
          href={posterUrl}
          download="gallery-share-poster.png"
        >
          Download share poster
        </a>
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
        <Image
          src={qrDataUrl}
          alt="QR code for the private gallery link"
          width={320}
          height={320}
          unoptimized
        />
        <a
          className="admin-secondary-button"
          href={qrDataUrl}
          download="gallery-qr-code.png"
        >
          Download QR image
        </a>
      </div>
      <div className="gallery-private-link">
        <a href={galleryUrl} target="_blank" rel="noreferrer">
          {galleryUrl}
        </a>
      </div>
      <div className="gallery-link-actions">
        <button
          className="admin-secondary-button"
          type="button"
          onClick={copyLink}
          disabled={copyState === "loading"}
        >
          {copyState === "loading" ? "Copying..." : "Copy gallery link"}
        </button>
        {copyState === "success" && <p role="status">Gallery link copied.</p>}
        {copyState === "error" && (
          <p role="alert">Could not copy the link. Copy it manually.</p>
        )}
      </div>
    </div>
  );
}
