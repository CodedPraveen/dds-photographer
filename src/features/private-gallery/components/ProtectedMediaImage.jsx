"use client";

import Image from "next/image";
import { useState } from "react";

import styles from "./PrivateGallery.module.css";

export function ProtectedMediaImage({ alt, className, ...props }) {
  const [status, setStatus] = useState("loading");

  return (
    <>
      <Image
        {...props}
        alt={alt}
        className={className}
        onLoad={() => setStatus("ready")}
        onError={() => setStatus("error")}
      />
      {status === "error" && (
        <span className={styles.imageFallback} aria-live="polite">
          Photo unavailable
        </span>
      )}
    </>
  );
}
