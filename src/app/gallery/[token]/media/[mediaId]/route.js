import {
  getMediaVariantRecord,
  parseMediaVariant,
  readMediaVariant,
} from "@/features/admin/server/media-derivatives.mjs";
import { prisma } from "@/features/admin/server/prisma";
import {
  getAuthorizedGalleryVisitor,
  getFaceSearchResultGrant,
  resolveGalleryToken,
} from "@/features/private-gallery/server/gallery-access";
import { isGalleryMediaDeliverable } from "@/features/private-gallery/server/media-availability";
import { downloadFile } from "@/lib/storage";

export const dynamic = "force-dynamic";
const MAX_RESPONSE_SIZE = 15 * 1024 * 1024;

const PALETTES = [
  ["#302a27", "#b99f87", "#f2e8dc"],
  ["#202325", "#76858a", "#e6e0d7"],
  ["#3a3029", "#9b765e", "#efe1d2"],
  ["#252126", "#786878", "#ece7e0"],
];

function hash(value) {
  return [...value].reduce((total, character) => {
    return (total * 31 + character.charCodeAt(0)) >>> 0;
  }, 0);
}

function escapeXml(value) {
  return value.replace(/[<>&"']/g, (character) => {
    return {
      "<": "&lt;",
      ">": "&gt;",
      "&": "&amp;",
      '"': "&quot;",
      "'": "&apos;",
    }[character];
  });
}

function renderDevelopmentMedia(gallery, media) {
  const palette = PALETTES[hash(media.id) % PALETTES.length];
  const title = escapeXml(gallery.title);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1200" role="img" aria-label="${escapeXml(media.altText)}">
  <defs>
    <linearGradient id="background" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${palette[0]}"/>
      <stop offset="1" stop-color="${palette[1]}"/>
    </linearGradient>
    <radialGradient id="light" cx="68%" cy="22%" r="58%">
      <stop offset="0" stop-color="${palette[2]}" stop-opacity=".72"/>
      <stop offset="1" stop-color="${palette[2]}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1600" height="1200" fill="url(#background)"/>
  <rect width="1600" height="1200" fill="url(#light)"/>
  <circle cx="590" cy="510" r="270" fill="none" stroke="${palette[2]}" stroke-opacity=".26" stroke-width="3"/>
  <circle cx="980" cy="690" r="360" fill="${palette[0]}" fill-opacity=".2"/>
  <text x="96" y="1050" fill="${palette[2]}" font-family="Arial, sans-serif" font-size="42" letter-spacing="8">DDS PHOTOGRAPHER</text>
  <text x="96" y="1115" fill="${palette[2]}" fill-opacity=".76" font-family="Arial, sans-serif" font-size="28">${title}</text>
</svg>`;
}

function denied() {
  return new Response("Not found", {
    status: 404,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
    },
  });
}

export async function GET(request, { params }) {
  const { mediaId, token } = await params;
  const variant = parseMediaVariant(
    new URL(request.url).searchParams.get("variant"),
  );
  if (!variant) return denied();
  const gallery = await resolveGalleryToken(token);

  if (!gallery) {
    return denied();
  }

  const media = gallery.media.find((item) => item.id === mediaId);

  if (!isGalleryMediaDeliverable(media)) {
    return denied();
  }

  if (!media.isCover) {
    const visitor = await getAuthorizedGalleryVisitor(gallery.id);

    if (!visitor) {
      return denied();
    }
    if (["FACE_SEARCH", "VIP_FACE_SEARCH"].includes(gallery.accessMode)) {
      const grant = await getFaceSearchResultGrant(
        gallery.id,
        visitor.id,
        mediaId,
      );
      if (!grant) return denied();
      const consent = await prisma.galleryFaceSearchConsent.findFirst({
        where: {
          id: grant.consentId,
          galleryId: gallery.id,
          visitorId: visitor.id,
          active: true,
          withdrawnAt: null,
        },
        select: { id: true },
      });
      if (!consent) return denied();
    }
  }

  // Preserve development placeholders without attempting derivative storage.
  if (media.storageKey.startsWith("development/")) {
    return new Response(renderDevelopmentMedia(gallery, media), {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        "Content-Type": "image/svg+xml; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex, nofollow, noarchive",
      },
    });
  }

  const selected =
    variant === "original"
      ? getMediaVariantRecord(media, variant)
      : await readMediaVariant({ prisma, media, variant });
  if (!selected?.storageKey) return denied();

  const headers = {
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
  };

  try {
    if (variant === "original" && media.sizeBytes > MAX_RESPONSE_SIZE) {
      return new Response("Media unavailable", {
        status: 503,
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    const body =
      variant === "original"
        ? await downloadFile(media.storageKey, media.storageProvider)
        : await downloadFile(selected.storageKey, selected.storageProvider);
    if (Buffer.isBuffer(body) && body.length > MAX_RESPONSE_SIZE) {
      return new Response("Media unavailable", {
        status: 503,
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/avif",
      "image/gif",
    ];

    const contentType = media.mimeType?.toLowerCase();

    if (!allowedTypes.includes(contentType)) {
      return denied();
    }

    return new Response(body, {
      headers: {
        ...headers,
        "Content-Type": selected.mimeType?.toLowerCase() || contentType,
        ...(Number.isInteger(selected.sizeBytes)
          ? { "Content-Length": String(selected.sizeBytes) }
          : {}),
        ...(selected.fallback
          ? { "X-Media-Derivative-Fallback": "original" }
          : {}),
      },
    });
  } catch {
    return new Response("Media unavailable", {
      status: 503,
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
}
