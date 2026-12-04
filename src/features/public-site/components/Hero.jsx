"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

import styles from "./Hero.module.css";

export function Hero({ items }) {
  const photoStackRef = useRef(null);

  useEffect(() => {
    const updateLcdAnchor = (event) => {
      const photoStack = photoStackRef.current;
      const { x, y, visible } = event.detail ?? {};

      if (!photoStack) return;

      if (!visible || !Number.isFinite(x) || !Number.isFinite(y)) {
        photoStack.dataset.lcdReady = "false";
        return;
      }

      photoStack.style.setProperty("--lcd-anchor-x", `${x}px`);
      photoStack.style.setProperty("--lcd-anchor-y", `${y}px`);
      photoStack.dataset.lcdReady = "true";
    };

    window.addEventListener("dds:lcd-anchor", updateLcdAnchor);
    if (window.__DDS_LCD_ANCHOR__) {
      updateLcdAnchor({ detail: window.__DDS_LCD_ANCHOR__ });
    }
    return () => window.removeEventListener("dds:lcd-anchor", updateLcdAnchor);
  }, []);

  return (
    <section className={styles.hero} data-motion-hero id="home">
      <div className={styles.stage}>
        <div className={styles.intro}>
          <p className={styles.brandMark}>DDS Photographer · India</p>
          <h1 className={styles.title}>A camera&apos;s story.</h1>
          <p className={styles.subtitle}>
            The people. The feeling. The frame that keeps it.
          </p>
        </div>

        <div
          aria-label="Featured photographs emerging from the camera"
          className={styles.photoStack}
          ref={photoStackRef}
        >
          {items.map((item, index) => (
            <figure
              className={styles.photoCard}
              data-motion-photo
              data-photo-index={index}
              key={item.id}
            >
              <Image
                alt={item.altText}
                className={styles.photo}
                fill
                fetchPriority={index === 0 ? "high" : "auto"}
                loading={index === 0 ? "eager" : "lazy"}
                sizes="(max-width: 767px) 48vw, 24vw"
                src={item.mediaUrl}
              />
            </figure>
          ))}
        </div>

        <p className={styles.storyCue}>
          One camera <span aria-hidden="true">·</span> a thousand ways to
          remember
        </p>

        <a
          aria-label="Continue to About"
          className={styles.scrollCue}
          href="#about"
        >
          Scroll to explore
          <span aria-hidden="true">↓</span>
        </a>
      </div>
    </section>
  );
}
