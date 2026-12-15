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
            <Link href={contact.email.href} tone="inverse">
              {contact.email.label}
            </Link>
            <Link href={contact.phone.href} tone="inverse">
              {contact.phone.label}
            </Link>
            <Text as="span" size="small" tone="inverse">
              {contact.location}
            </Text>
          </FooterColumn>

          <FooterColumn title="Follow us">
            {socialLinks.map((link) => (
              <Link
                href={link.href}
                key={link.label}
                target="_blank"
                tone="inverse"
              >
                {link.label}
              </Link>
            ))}
          </FooterColumn>
        </div>

        <div className={styles.bottom}>
          <Text as="p" size="caption" tone="inverse">
            © 2026 DDS Photographer — Crafted with care.
          </Text>
          <Link href="/#home" tone="inverse">
            Back to top ↑
          </Link>
        </div>
      </Container>
    </footer>
  );
}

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
