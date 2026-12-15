"use client";

import {
  faBehance,
  faFacebookF,
  faInstagram,
  faPinterestP,
} from "@fortawesome/free-brands-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { ArrowUp } from "lucide-react";

import { Container } from "@/components/ui/container/Container";
import { Link } from "@/components/ui/link/Link";
import { Text } from "@/components/ui/typography/Text";

import styles from "./Footer.module.css";

export function Footer({ socialLinks }) {
  return (
    <footer className={styles.footer}>
      <Container>
        <div className={styles.main}>
          <div className={styles.brandBlock}>
            <p className={styles.brand}>DDS</p>
            <p className={styles.brandSubline}>PHOTOGRAPHY</p>
            <span aria-hidden="true" className={styles.brandRule} />
          </div>

          <nav aria-label="Social media">
            <FooterColumn className={styles.socialColumn} title="Follow us">
              {socialLinks.map((link) => {
                const icon = socialIcons[link.label] || faInstagram;
                return (
                  <Link
                    aria-label={`Follow DDS Photographer on ${link.label}`}
                    className={styles.iconLink}
                    href={link.href}
                    key={link.label}
                    rel="noopener noreferrer"
                    target="_blank"
                    tone="inverse"
                  >
                    <span className={styles.socialIcon}>
                      <FontAwesomeIcon aria-hidden="true" icon={icon} />
                    </span>
                  </Link>
                );
              })}
            </FooterColumn>
          </nav>
        </div>

        <div className={styles.bottom}>
          <Text as="p" size="caption" tone="inverse">
            © 2026 DDS Photographer — Crafted with care.
          </Text>
          <Link
            aria-label="Back to top"
            className={styles.backToTop}
            href="/#home"
            tone="inverse"
          >
            <span>Back to top</span>
            <span className={styles.arrowButton}>
              <ArrowUp aria-hidden="true" size={20} strokeWidth={1.5} />
            </span>
          </Link>
        </div>
      </Container>
    </footer>
  );
}

const socialIcons = {
  Behance: faBehance,
  Facebook: faFacebookF,
  Instagram: faInstagram,
  Pinterest: faPinterestP,
};

function FooterColumn({ children, className, title }) {
  return (
    <div className={`${styles.column} ${className || ""}`}>
      <Text as="p" className={styles.columnTitle} size="caption" tone="inverse">
        {title}
      </Text>
      <div className={styles.columnLinks}>{children}</div>
    </div>
  );
}
