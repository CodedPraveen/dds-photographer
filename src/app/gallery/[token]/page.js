import { notFound } from "next/navigation";

import { GalleryEntry } from "@/features/private-gallery/components/GalleryEntry";
import { GalleryPinForm } from "@/features/private-gallery/components/GalleryPinForm";
import { PrivateGallery } from "@/features/private-gallery/components/PrivateGallery";
import {
  getAuthorizedGalleryVisitor,
  resolveGalleryToken,
} from "@/features/private-gallery/server/gallery-access";
import { isGalleryPinVerified } from "@/features/private-gallery/server/gallery-pin.mjs";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Private Gallery | DDS Photographer",
  description: "A private DDS Photographer client gallery.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default async function GalleryPage({ params }) {
  const { token } = await params;
  const gallery = await resolveGalleryToken(token);

  if (!gallery) {
    notFound();
  }

  const visitor = await getAuthorizedGalleryVisitor(gallery.id);

  if (!visitor) {
    if (gallery.pinHash && !(await isGalleryPinVerified(gallery.id))) {
      return <GalleryPinForm token={token} />;
    }
    return <GalleryEntry gallery={gallery} token={token} />;
  }

  // Gallery access already requires the combined terms consent. The face
  // search UI uses that same consent state; no second consent is requested.
  const faceSearchConsented = visitor.consent === true;

  return (
    <PrivateGallery
      gallery={gallery}
      token={token}
      faceSearchConsented={faceSearchConsented}
    />
  );
}
