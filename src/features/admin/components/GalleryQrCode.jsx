"use client";

import Image from "next/image";
import { useState } from "react";

export default function GalleryQrCode({ galleryUrl, qrDataUrl }) {
  const [copyState, setCopyState] = useState("idle");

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
