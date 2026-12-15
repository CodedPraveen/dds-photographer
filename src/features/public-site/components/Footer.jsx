"use client";

import {
  ArrowUp,
  BriefcaseBusiness,
  Camera,
  Mail,
  MapPin,
  Phone,
  Pin,
  Users,
} from "lucide-react";

import { Container } from "@/components/ui/container/Container";
import { Link } from "@/components/ui/link/Link";
import { Text } from "@/components/ui/typography/Text";

import styles from "./Footer.module.css";

export function Footer({ contact, socialLinks }) {
  return (
    <footer className={styles.footer}>
      <Container>
        <div className={styles.main}>
          <div className={styles.brandBlock}>
            <p className={styles.brand}>DDS</p>
            <p className={styles.brandSubline}>PHOTOGRAPHY</p>
            <span aria-hidden="true" className={styles.brandRule} />
            <Text
              as="p"
              className={styles.brandCopy}
              size="small"
              tone="inverse"
            >
              Thoughtful photography for weddings, people, places, and the
              stories worth remembering.
            </Text>
          </div>

          <FooterColumn title="Contact">
            <Link className={styles.iconLink} href={contact.email.href} tone="inverse">
              <Mail aria-hidden="true" size={20} strokeWidth={1.5} />
              {contact.email.label}
            </Link>
            <Link className={styles.iconLink} href={contact.phone.href} tone="inverse">
              <Phone aria-hidden="true" size={20} strokeWidth={1.5} />
              {contact.phone.label}
            </Link>
            <Text as="span" className={styles.iconLink} size="small" tone="inverse">
              <MapPin aria-hidden="true" size={20} strokeWidth={1.5} />
              {contact.location}
            </Text>
          </FooterColumn>

          <nav aria-label="Social media">
            <FooterColumn title="Follow us">
              {socialLinks.map((link) => {
                const Icon = socialIcons[link.label] || Camera;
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
                  <Icon aria-hidden="true" size={20} strokeWidth={1.5} />
                </span>
                {link.label}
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
          <Link className={styles.backToTop} href="/#home" tone="inverse">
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
  Behance: BriefcaseBusiness,
  Facebook: Users,
  Instagram: Camera,
  Pinterest: Pin,
  YouTube: Camera,
};

function FooterColumn({ children, title }) {
  return (
    <div className={styles.column}>
      <Text as="p" className={styles.columnTitle} size="caption" tone="inverse">
        {title}
      </Text>
      <div className={styles.columnLinks}>{children}</div>
    </div>
  );
}
