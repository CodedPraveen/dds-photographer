"use client";

import Image from "next/image";
import { useState } from "react";

import styles from "./PrivateGallery.module.css";

export function ProtectedMediaImage({ alt, className, natural = false, ...props }) {
  const [status, setStatus] = useState("loading");

  return (
    <>
      {natural ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img {...props} alt={alt} className={className} onLoad={() => setStatus("ready")} onError={() => setStatus("error")} />
      ) : (
        <Image {...props} alt={alt} className={className} onLoad={() => setStatus("ready")} onError={() => setStatus("error")} />
      )}
      {status === "error" && (
        <span className={styles.imageFallback} aria-live="polite">
          Photo unavailable
        </span>
      )}
    </>
  );
}
