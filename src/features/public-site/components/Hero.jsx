"use client";

import Image from "next/image";

import styles from "./Hero.module.css";

export function Hero({ items }) {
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
          aria-label="Featured photographs in a viewfinder"
          className={styles.tunnel}
        >
          <div className={styles.viewfinder} aria-hidden="true" />
          <div className={styles.photoStack}>
            {items.map((item, index) => (
              <figure
                className={styles.photoCard}
                data-motion-photo
                key={item.id}
              >
                <Image
                  alt={item.altText}
                  className={styles.photo}
                  fill
                  fetchPriority={index === 0 ? "high" : "auto"}
                  loading={index === 0 ? "eager" : "lazy"}
                  sizes="(max-width: 767px) 72vw, 42vw"
                  src={item.mediaUrl}
                />
              </figure>
            ))}
          </div>
        </div>
        <p className={styles.storyCue}>
          One camera <span aria-hidden="true">·</span> a thousand ways to
          remember
        </p>
        <a
          aria-label="Continue to About"
          className={`${styles.scrollCue} hover:text-red hover:bg-yellow-400`}
          href="#about"
        >
          Scroll to explore <span aria-hidden="true">↓</span>
        </a>
      </div>
    </section>
  );
}
