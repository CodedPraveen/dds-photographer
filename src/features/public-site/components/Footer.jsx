"use client";

import { faBehance, faFacebookF, faInstagram, faPinterestP } from "@fortawesome/free-brands-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import { Container } from "@/components/ui/container/Container";
import { Link } from "@/components/ui/link/Link";

import styles from "./Footer.module.css";

export function Footer({ socialLinks }) {
  return (
    <footer className={styles.footer}>
      <Container>
        <div className={styles.row}>
          <div className={styles.identity}>
            <Link className={styles.brand} href="/#home" tone="inverse">DDS</Link>
            <p className={styles.tagline}>Photographs for the days you want to remember.</p>
          </div>
          <nav aria-label="Social media" className={styles.social}>
            {socialLinks.map((link) => {
              const icon = socialIcons[link.label] || faInstagram;
              return <Link aria-label={`Follow DDS Photographer on ${link.label}`} className={styles.socialLink} href={link.href} key={link.label} rel="noopener noreferrer" target="_blank" tone="inverse"><FontAwesomeIcon aria-hidden="true" icon={icon} /></Link>;
            })}
          </nav>
        </div>
        <p className={styles.copyright}>© 2026 DDS Photography</p>
      </Container>
    </footer>
  );
}

const socialIcons = { Behance: faBehance, Facebook: faFacebookF, Instagram: faInstagram, Pinterest: faPinterestP };
