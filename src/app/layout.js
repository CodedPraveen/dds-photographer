import "./globals.css";

import NetworkStatus from "@/components/ui/network-status/NetworkStatus";
import { siteConfig } from "@/config/site";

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
  },

  twitter: {
    card: "summary_large_image",
    title: "DDS Photographer | Capturing Timeless Moments",
    description: siteConfig.description,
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
    <html lang="en">
      <body>
        <NetworkStatus />
        {children}
      </body>
    </html>
  );
}
