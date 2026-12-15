"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import { Container } from "@/components/ui/container/Container";
import { Section } from "@/components/ui/section/Section";
import { Heading } from "@/components/ui/typography/Heading";
import { Text } from "@/components/ui/typography/Text";

import styles from "./Portfolio.module.css";

export function Portfolio({ items }) {
  const activeItems = items
    .filter((item) => item.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const [selected, setSelected] = useState(null);
  const [hovered, setHovered] = useState(null);
  const [mobilePage, setMobilePage] = useState(0);
  const closeRef = useRef(null);
  const largeRef = useRef(null);
  const returnFocus = useRef(null);

  useEffect(() => {
    if (selected === null) returnFocus.current?.focus();
  }, [selected]);

  useEffect(() => {
    if (
      selected === null ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const source = returnFocus.current?.getBoundingClientRect();
    const target = largeRef.current?.getBoundingClientRect();
    if (!source || !target) return;
    const dx = source.left + source.width / 2 - target.left - target.width / 2;
    const dy = source.top + source.height / 2 - target.top - target.height / 2;
    largeRef.current.animate(
      [
        {
          transform: `translate(${dx}px, ${dy}px) scale(${source.width / target.width})`,
          opacity: 0.6,
        },
        { transform: "translate(0, 0) scale(1)", opacity: 1 },
      ],
      { duration: 420, easing: "cubic-bezier(.2,.7,.2,1)" },
    );
  }, [selected]);

  useEffect(() => {
    if (selected === null) return;
    if (document.activeElement === returnFocus.current)
      closeRef.current?.focus();
    const onKey = (event) => {
      if (event.key === "Escape") setSelected(null);
      if (event.key === "ArrowRight")
        setSelected((value) => (value + 1) % activeItems.length);
      if (event.key === "ArrowLeft")
        setSelected(
          (value) => (value - 1 + activeItems.length) % activeItems.length,
        );
      if (event.key === "Tab") {
        const controls = document.querySelectorAll("[data-lightbox-control]");
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [selected, activeItems.length]);

  const open = (index, target) => {
    returnFocus.current = target;
    setSelected(index);
  };

  const mobilePageSize = 8;
  const mobilePageCount = Math.max(1, Math.ceil(activeItems.length / mobilePageSize));
  const mobileItems = activeItems.slice(
    mobilePage * mobilePageSize,
    (mobilePage + 1) * mobilePageSize,
  );
  const goToMobilePage = (nextPage) => {
    setMobilePage(nextPage);
    document.getElementById("portfolio")?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "start",
    });
  };
  const renderItem = (item, globalIndex) => (
    <button
      aria-label={`Open ${item.title}, frame ${globalIndex + 1} of ${activeItems.length}`}
      className={styles.item}
      key={item.id}
      onClick={(event) => open(globalIndex, event.currentTarget)}
      onPointerEnter={() => setHovered(globalIndex)}
      onPointerLeave={(event) => {
        event.currentTarget.style.removeProperty("--tilt-x");
        event.currentTarget.style.removeProperty("--tilt-y");
        setHovered(null);
      }}
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse") return;
        const bounds = event.currentTarget.getBoundingClientRect();
        event.currentTarget.style.setProperty(
          "--tilt-x",
          `${((event.clientY - bounds.top) / bounds.height - 0.5) * -5}deg`,
        );
        event.currentTarget.style.setProperty(
          "--tilt-y",
          `${((event.clientX - bounds.left) / bounds.width - 0.5) * 5}deg`,
        );
      }}
      style={{
        "--arc-angle": `${((globalIndex % 5) - 2) * -3}deg`,
        "--arc-depth": `${Math.abs((globalIndex % 5) - 2) * -16}px`,
        "--hover-depth":
          hovered === globalIndex
            ? "35px"
            : hovered !== null
              ? "-14px"
              : "0px",
      }}
      type="button"
    >
      <span className={styles.imageWrap}>
        <Image
          alt={item.altText}
          className={styles.image}
          fill
          loading={item.mediaUrl.endsWith(".svg") ? "eager" : "lazy"}
          unoptimized={item.mediaUrl.endsWith(".svg")}
          sizes="(max-width: 639px) 45vw, (max-width: 1023px) 42vw, 18vw"
          src={item.mediaUrl}
        />
      </span>
      <span className={styles.caption}>
        <span>{String(globalIndex + 1).padStart(2, "0")}</span>
        <span>{item.title}</span>
      </span>
    </button>
  );

  return (
    <Section className={styles.section} data-motion-portfolio id="portfolio">
      <Container className={styles.content}>
        <div className={styles.header} data-motion-reveal>
          <div>
            <Text as="p" className={styles.eyebrow} size="caption" tone="muted">
              The collection · selected frames
            </Text>
            <Heading as="h2">Life, as it happened.</Heading>
          </div>
          <Text as="p" className={styles.intro} tone="muted">
            A few frames from the celebrations, people, and places that stay
            with us.
          </Text>
        </div>
        <div className={styles.desktopWall}>
          <div className={styles.wall}>
            {activeItems.map((item, index) => renderItem(item, index))}
          </div>
        </div>
        <div className={styles.mobileWall}>
          <div className={styles.wall}>
            {mobileItems.map((item, index) =>
              renderItem(item, mobilePage * mobilePageSize + index),
            )}
          </div>
          <div className={styles.pagination} aria-label="Collection pages">
            <button
              aria-label="Previous collection page"
              disabled={mobilePage === 0}
              onClick={() => goToMobilePage(Math.max(0, mobilePage - 1))}
              type="button"
            >
              Previous
            </button>
            <span aria-live="polite">
              {mobilePage + 1} / {mobilePageCount}
            </span>
            <button
              aria-label="Next collection page"
              disabled={mobilePage === mobilePageCount - 1}
              onClick={() =>
                goToMobilePage(Math.min(mobilePageCount - 1, mobilePage + 1))
              }
              type="button"
            >
              Next
            </button>
          </div>
        </div>
      </Container>
      {selected !== null && (
        <div
          className={styles.lightbox}
          role="dialog"
          aria-modal="true"
          aria-label="Collection photograph viewer"
        >
          <button
            className={styles.close}
            data-lightbox-control
            ref={closeRef}
            onClick={() => setSelected(null)}
            type="button"
          >
            Close ×
          </button>
          <button
            className={styles.previous}
            data-lightbox-control
            onClick={() =>
              setSelected(
                (selected - 1 + activeItems.length) % activeItems.length,
              )
            }
            type="button"
            aria-label="Previous photograph"
          >
            ←
          </button>
          <figure
            className={styles.largeFrame}
            key={activeItems[selected].id}
            ref={largeRef}
          >
            <Image
              alt={activeItems[selected].altText}
              className={styles.largeImage}
              fill
              sizes="90vw"
              src={activeItems[selected].largeMediaUrl || activeItems[selected].mediaUrl}
            />
            <figcaption>
              {String(selected + 1).padStart(2, "0")} / {activeItems.length} ·{" "}
              {activeItems[selected].title}
            </figcaption>
          </figure>
          <button
            className={styles.next}
            data-lightbox-control
            onClick={() => setSelected((selected + 1) % activeItems.length)}
            type="button"
            aria-label="Next photograph"
          >
            →
          </button>
        </div>
      )}
    </Section>
  );
}
