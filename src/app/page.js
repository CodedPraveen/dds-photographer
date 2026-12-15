import { prisma } from "@/features/admin/server/prisma";
import { CardsHeroClient } from "@/features/motion/components/CardsHeroClient";
import { MotionExperience } from "@/features/motion/components/MotionExperience";
import { About } from "@/features/public-site/components/About";
import { Contact } from "@/features/public-site/components/Contact";
import { Footer } from "@/features/public-site/components/Footer";
import { Navbar } from "@/features/public-site/components/Navbar";
import { Portfolio } from "@/features/public-site/components/Portfolio";
import { Services } from "@/features/public-site/components/Services";
import { publicSiteContent } from "@/features/public-site/content/site-content";
import { resolveStorefrontContent } from "@/features/storefront/server/resolve-content.mjs";

import styles from "./page.module.css";

export const metadata = {
  title: "DDS Photographer",
  description:
    "DDS Photographer public website preview featuring portfolio, services, and contact information.",
};

export const dynamic = "force-dynamic";

export default async function Home() {
  let images = [];
  try {
    images = await prisma.storefrontImage.findMany();
  } catch (error) {
    console.error("Storefront images unavailable; using placeholders.", error?.code || error?.name || "unknown");
  }
  const storefront = resolveStorefrontContent(publicSiteContent, images);
  return (
    <div className={styles.site}>
      <a className={styles.skipLink} href="#main-content">
        Skip to main content
      </a>
      <Navbar items={publicSiteContent.navigation} />
      <MotionExperience />
      <main id="main-content">
        <CardsHeroClient pictures={storefront.hero.map((item) => item.mediaUrl)} />
        <About content={storefront.about} />
        <Portfolio items={storefront.portfolio} />
        <Services items={storefront.services} />
        <Contact content={publicSiteContent.contact} headingLevel="h2" />
      </main>
      <Footer
        contact={publicSiteContent.contact}
        navigation={publicSiteContent.navigation}
        services={publicSiteContent.services}
        socialLinks={publicSiteContent.socialLinks}
      />
    </div>
  );
}
