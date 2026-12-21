import "./globals.css";

import { VercelToolbar } from "@vercel/toolbar/next";
import { Inter, Nunito, Oswald, Space_Grotesk } from "next/font/google";

import NetworkStatus from "@/components/ui/network-status/NetworkStatus";
import { siteConfig } from "@/config/site";

const inter = Inter({
  variable: "--font-inter",
  display: "swap",
  fallback: ["Arial", "Helvetica", "sans-serif"],
  subsets: ["latin"],
  weight: ["400", "600"],
});
const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  display: "swap",
  subsets: ["latin"],
  weight: ["700"],
});
const oswald = Oswald({
  variable: "--font-oswald",
  display: "swap",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});
const nunito = Nunito({
  variable: "--font-nunito",
  display: "swap",
  subsets: ["latin"],
  weight: ["400", "600", "700"],
});

export const metadata = {
  metadataBase: siteConfig.url,

  title: {
    default: "DDS Photographer | Capturing Timeless Moments",
    template: "%s | DDS Photographer",
  },

  description: siteConfig.description,

  applicationName: siteConfig.name,

  openGraph: {
    type: "website",
    siteName: siteConfig.name,
    title: "DDS Photographer | Capturing Timeless Moments",
    description: siteConfig.description,
    url: "/",
    images: [
      {
        url: "/opengraph.png",
        width: 1200,
        height: 630,
        alt: "DDS Photographer",
      },
    ],
  },

  twitter: {
    card: "summary_large_image",
    title: "DDS Photographer | Capturing Timeless Moments",
    description: siteConfig.description,
    images: ["/opengraph.png"],
  },

  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
};


export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable} ${oswald.variable} ${nunito.variable}`}>
      <body>
        <NetworkStatus />
        {process.env.NODE_ENV === "development" ? <VercelToolbar /> : null}
        {children}
      </body>
    </html>
  );
}
