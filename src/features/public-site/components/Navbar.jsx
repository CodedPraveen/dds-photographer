"use client";

import { ArrowUp, Home, Images, Info, Mail } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { Container } from "@/components/ui/container/Container";
import { Link } from "@/components/ui/link/Link";
import { cn } from "@/lib/ui/cn";

import styles from "./Navbar.module.css";

export function Navbar({ items }) {
  const pathname = usePathname();
  const [isScrolled, setIsScrolled] = useState(false);
  const [isFooterVisible, setIsFooterVisible] = useState(false);
  const [activeSection, setActiveSection] = useState(
    pathname === "/contact" ? "contact" : "home",
  );

  useEffect(() => {
    const updateScrollState = () => setIsScrolled(window.scrollY > 8);

    updateScrollState();
    window.addEventListener("scroll", updateScrollState, { passive: true });

    return () => window.removeEventListener("scroll", updateScrollState);
  }, []);

  useEffect(() => {
    const sections = items
      .map((item) => item.href.split("#")[1])
      .filter(Boolean)
      .filter((id, index, sectionIds) => sectionIds.indexOf(id) === index)
      .map((id) => document.getElementById(id))
      .filter(Boolean);
    if (pathname === "/") {
      const contactSection = document.getElementById("contact");
      if (contactSection && !sections.includes(contactSection)) sections.push(contactSection);
    }
    if (!sections.length) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) setActiveSection(visible.target.id);
      },
      { rootMargin: "-20% 0px -60%", threshold: [0.1, 0.35, 0.6] },
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [items]);

  useEffect(() => {
    const footer = document.querySelector("footer");
    if (!footer) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setIsFooterVisible(entry.isIntersecting),
        {
          threshold: 0,
          // Trigger before the footer reaches the bottom navigation, so the
          // two states do not rapidly alternate at the viewport edge.
          rootMargin: "0px 0px -12% 0px",
        },
    );
    observer.observe(footer);
    return () => observer.disconnect();
  }, []);

  const isActive = (item) => {
    const hash = item.href.split("#")[1];
    if (item.label === "Contact" && pathname === "/") {
      return activeSection === "contact";
    }
    return hash
      ? pathname === "/" && activeSection === hash
      : pathname === item.href;
  };
  const selectNavigationItem = (item) => {
    const hash = item.href.split("#")[1];
    if (hash) setActiveSection(hash);
  };
  const mobileIcons = { About: Info, Contact: Mail, Work: Images, Services: Images };
  const mobileItems = [...items].sort(
    (a, b) => ["About", "Work", "Services", "Contact"].indexOf(a.label) - ["About", "Work", "Services", "Contact"].indexOf(b.label),
  );

  return (
    <header
      className={cn(
        styles.header,
        isScrolled && styles.scrolled,
        isFooterVisible && styles.footerVisible,
      )}
      suppressHydrationWarning
    >
      <Container className={styles.container}>
        <Link className={styles.brand} href="/#home" tone="inverse">
          DDS Photography
        </Link>

        <nav aria-label="Primary navigation" className={styles.desktopNav}>
          {items.map((item) => (
            <Link
              className={styles.navLink}
              href={item.href}
              key={item.href}
              aria-current={isActive(item) ? "page" : undefined}
              onClick={() => selectNavigationItem(item)}
              tone="inverse"
            >
              {item.label}
            </Link>
          ))}
        </nav>

      </Container>

      <nav
        aria-label="Mobile bottom navigation"
        className={styles.bottomNav}
        suppressHydrationWarning
      >
        {mobileItems.map((item) => {
          const Icon = mobileIcons[item.label] || Info;
          return (
            <Link
              aria-current={isActive(item) ? "page" : undefined}
              aria-label={item.label}
              className={cn(styles.bottomLink, isActive(item) && styles.bottomLinkActive)}
              href={item.href}
              key={item.href}
              onClick={() => selectNavigationItem(item)}
              tone="inverse"
            >
              <span aria-hidden="true" className={styles.bottomIndicator} />
              <Icon aria-hidden="true" size={26} strokeWidth={1.7} />
              <span className={styles.bottomLabel}>{item.label}</span>
            </Link>
          );
        })}
        <button
          aria-label="Back to top"
          className={styles.bottomLink}
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          type="button"
        >
          <ArrowUp aria-hidden="true" size={26} strokeWidth={1.7} />
          <span className={styles.bottomLabel}>Top</span>
        </button>
      </nav>
    </header>
  );
}
