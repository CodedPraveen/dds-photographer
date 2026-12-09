"use client";

import { useEffect } from "react";

export function MotionOrchestrator() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false;
    let cleanup;

    Promise.all([import("gsap"), import("gsap/ScrollTrigger")])
      .then(([{ gsap }, { ScrollTrigger }]) => {
        if (cancelled) return;
        gsap.registerPlugin(ScrollTrigger);
        const context = gsap.context(() => {
          const hero = document.querySelector("[data-motion-hero]");
          const frames = gsap.utils.toArray("[data-motion-photo]");
          if (hero && frames.length) {
            gsap.set(frames, { xPercent: -50, yPercent: -50 });
            frames.forEach((frame, index) => {
              gsap.set(frame, {
                z: -index * 350,
                opacity: index > 2 ? 0.5 : 1,
              });
            });
            gsap
              .timeline({
                scrollTrigger: {
                  trigger: hero,
                  start: "top top",
                  end: "bottom bottom",
                  scrub: 1,
                },
              })
              .to(frames, {
                z: "+=1350",
                stagger: 0.24,
                ease: "none",
                duration: 1,
              });
          }
          gsap.utils.toArray("[data-motion-reveal]").forEach((item) => {
            gsap.fromTo(
              item,
              { opacity: 0, y: 20 },
              {
                opacity: 1,
                y: 0,
                duration: 0.7,
                ease: "power2.out",
                scrollTrigger: { trigger: item, start: "top 88%", once: true },
              },
            );
          });
          [
            "#about [data-subtle-parallax]",
            "#contact [data-subtle-parallax]",
          ].forEach((selector) => {
            const element = document.querySelector(selector);
            if (element)
              gsap.to(element, {
                y: -18,
                ease: "none",
                scrollTrigger: {
                  trigger: element,
                  start: "top bottom",
                  end: "bottom top",
                  scrub: 1,
                },
              });
          });
        });
        cleanup = () => context.revert();
      })
      .catch((error) =>
        console.error("Motion enhancement failed to initialize.", error),
      );
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);
  return null;
}
