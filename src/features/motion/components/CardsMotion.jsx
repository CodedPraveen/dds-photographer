"use client";

import { ArrowDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { createStudio, defaultProject, loadMedia } from "@/lib/motion/studio";

import styles from "./CardsMotion.module.css";

const SETTINGS = { motion: "columns", ratio: "16:9", mode: "cards", duration: 10 };

const merge = (a, b) => {
  const output = { ...a };
  for (const key in b) {
    output[key] = b[key] && typeof b[key] === "object" && !Array.isArray(b[key]) && a?.[key] && typeof a[key] === "object"
      ? merge(a[key], b[key])
      : b[key];
  }
  return output;
};

export default function CardsMotion({ pictures }) {
  const ref = useRef(null);
  const studioRef = useRef(null);
  const frameRef = useRef(0);
  const [showScrollPrompt, setShowScrollPrompt] = useState(true);
  const safePictures = pictures.filter(Boolean);
  const pictureKey = safePictures.join("|");

  useEffect(() => {
    const onScroll = () => {
      if (window.scrollY >= 40) setShowScrollPrompt(false);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    const sources = pictureKey.split("|").filter(Boolean);
    if (!canvas || !sources.length) return undefined;

    let live = true;
    let visible = true;
    let hidden = document.hidden;
    const project = merge(defaultProject(), SETTINGS);
    const studio = studioRef.current || createStudio({
      fonts: { sans: "system-ui, sans-serif", serif: "Georgia, serif", display: "system-ui, sans-serif", mono: "ui-monospace, monospace" },
      loadFont3d: async () => ({}),
    });
    studioRef.current = studio;

    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }, { threshold: 0.01 });
    observer.observe(canvas);

    const render = (now) => {
      if (!live) return;
      frameRef.current = requestAnimationFrame(render);
      if (!visible || hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.round(canvas.clientWidth * dpr);
      const height = Math.round(canvas.clientHeight * dpr);
      if (width <= 0 || height <= 0) return;
      studio.renderTo(canvas, width, height, (now / 1000) % project.duration);
    };

    Promise.all(sources.map((src) => loadMedia(src, { kind: "image" }))).then((media) => {
      if (!live) return;
      studio.apply(project, media);

      // Paint the first frame before removing the loading image. This avoids
      // a one-frame flash while the animated canvas takes over.
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.round(canvas.clientWidth * dpr);
      const height = Math.round(canvas.clientHeight * dpr);
      if (width > 0 && height > 0) {
        studio.renderTo(canvas, width, height, 0);
      }
      frameRef.current = requestAnimationFrame(render);
    }).catch(() => undefined);

    const onVisibility = () => { hidden = document.hidden; };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      live = false;
      cancelAnimationFrame(frameRef.current);
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      studio.dispose();
      studioRef.current = null;
    };
  }, [pictureKey]);

  return (
    <section aria-label="Featured photography" style={{ position: "relative", minHeight: "100svh", overflow: "hidden", background: "#161820" }}>
      <canvas ref={ref} style={{ display: "block", width: "100%", height: "100svh" }} />
      <div
        aria-hidden={!showScrollPrompt}
        className={`${styles.scrollButton} ${!showScrollPrompt ? styles.scrollButtonHidden : ""}`}
      >
        <span>Scroll down</span>
        <ArrowDown aria-hidden="true" size={20} strokeWidth={1.8} />
      </div>
    </section>
  );
}
