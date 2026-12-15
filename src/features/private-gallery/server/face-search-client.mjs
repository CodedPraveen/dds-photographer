import "server-only";

import sharp from "sharp";

import { isDevelopmentFaceSearchGallery } from "./development-face-eligibility.mjs";
import {
  FACE_SEARCH_NOTICE_VERSION,
  SUPPORTED_SELFIE_TYPES,
} from "./find-my-photos-contract.mjs";

const timeoutMs = 10_000;
const maxImageEdge = 4096;
const maxImagePixels = 4_000_000;
const maxInputPixels = 40_000_000;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export class SelfieDimensionsError extends Error {}

function stripPngAncillaryChunks(bytes) {
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE))
    throw new Error("Face search image normalization produced invalid PNG.");
  const chunks = [bytes.subarray(0, 8)];
  let offset = 8;
  let ended = false;
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > bytes.length)
      throw new Error("Face search image normalization produced invalid PNG.");
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    if (type === "IHDR" || type === "IDAT" || type === "IEND")
      chunks.push(bytes.subarray(offset, end));
    offset = end;
    if (type === "IEND") {
      ended = true;
      break;
    }
  }
  if (!ended || offset !== bytes.length)
    throw new Error("Face search image normalization produced invalid PNG.");
  return Buffer.concat(chunks);
}

function serviceConfig() {
  return {
    url: process.env.FACE_SEARCH_SERVICE_URL,
    secret: process.env.FACE_SEARCH_SERVICE_SECRET,
  };
}

async function request(path, options = {}) {
  const { url, secret } = serviceConfig();
  if (!url || !secret)
    throw new Error("Face search service is not configured.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${url.replace(/\/$/, "")}${path}`, {
      ...options,
      headers: { "X-Dev-Face-Secret": secret, ...(options.headers || {}) },
      cache: "no-store",
      signal: controller.signal,
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body || typeof body !== "object") {
      const error = new Error(
        typeof body?.detail === "string"
          ? body.detail
          : "Face search service unavailable.",
      );
      error.status = response.status;
      error.code =
        typeof body?.detail === "string" ? body.detail : "service_unavailable";
      throw error;
    }
    return body;
  } catch (error) {
    if (controller.signal.aborted) {
      const timeoutError = new Error("Face search service timed out.", {
        cause: error,
      });
      timeoutError.code = "service_timeout";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function normalizeDevelopmentImage(bytes) {
  const image = sharp(bytes, {
    failOn: "error",
    limitInputPixels: maxInputPixels,
  });

  try {
    const metadata = await image.metadata();
    const { format, width, height, orientation } = metadata;

    if (!SUPPORTED_SELFIE_TYPES.includes(`image/${format}`))
      throw new Error("Unsupported selfie image format.");

    if (!width || !height) throw new Error("Invalid selfie image dimensions.");

    // EXIF orientations 5–8 rotate the image and swap its dimensions.
    const swapsDimensions = [5, 6, 7, 8].includes(orientation);
    const orientedWidth = swapsDimensions ? height : width;
    const orientedHeight = swapsDimensions ? width : height;

    // Calculate a scale that respects both output limits.
    const scale = Math.min(
      1,
      maxImageEdge / Math.max(orientedWidth, orientedHeight),
      Math.sqrt(maxImagePixels / (orientedWidth * orientedHeight)),
    );

    const targetWidth = Math.max(1, Math.floor(orientedWidth * scale));
    const targetHeight = Math.max(1, Math.floor(orientedHeight * scale));

    const normalized = await image
      .rotate()
      .resize({
        width: targetWidth,
        height: targetHeight,
        fit: "inside",
        withoutEnlargement: true,
      })
      .removeAlpha()
      .png({ compressionLevel: 9 })
      .toBuffer();

    return stripPngAncillaryChunks(normalized);
  } catch (error) {
    if (error.message?.includes("pixel limit")) {
      throw new SelfieDimensionsError(
        "Selfie exceeds the maximum input pixel limit.",
        { cause: error },
      );
    }

    throw error;
  }
}

export async function indexDevelopmentMedia({
  galleryId,
  mediaId,
  revision,
  participantId,
  authorizationRef,
  bytes,
}) {
  const body = JSON.stringify({
    media_revision: revision,
    image_base64: Buffer.from(bytes).toString("base64"),
    authorization_ref: authorizationRef,
    participant_id: participantId,
    model_id: "sface",
    model_version: "2021dec",
  });
  return request(
    `/development/galleries/${encodeURIComponent(galleryId)}/media/${encodeURIComponent(mediaId)}/index`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body },
  );
}

export async function replaceDevelopmentMedia({
  galleryId,
  mediaId,
  revision,
  participantId,
  authorizationRef,
  bytes,
}) {
  const body = JSON.stringify({
    media_revision: revision,
    image_base64: Buffer.from(bytes).toString("base64"),
    authorization_ref: authorizationRef,
    participant_id: participantId,
    model_id: "sface",
    model_version: "2021dec",
  });
  return request(
    `/development/galleries/${encodeURIComponent(galleryId)}/media/${encodeURIComponent(mediaId)}/replace`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body },
  );
}

export async function deleteDevelopmentMedia({ galleryId, mediaId }) {
  return request(
    `/development/galleries/${encodeURIComponent(galleryId)}/media/${encodeURIComponent(mediaId)}`,
    { method: "DELETE" },
  );
}

export async function registerDevelopmentGallery(galleryId, authorizationRef) {
  return request(`/development/galleries/${encodeURIComponent(galleryId)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ authorization_ref: authorizationRef }),
  });
}

export async function registerDevelopmentParticipant(
  participantId,
  authorizationRef,
) {
  return request(
    `/development/participants/${encodeURIComponent(participantId)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        authorization_ref: authorizationRef,
        adult_fixture: true,
      }),
    },
  );
}

export async function grantDevelopmentConsent(
  galleryId,
  participantId,
  noticeVersion,
) {
  return request(
    `/development/galleries/${encodeURIComponent(galleryId)}/consent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        participant_id: participantId,
        notice_version: noticeVersion,
      }),
    },
  );
}

export async function recordDevelopmentFaceSearchConsent({
  gallery,
  visitor,
  prisma,
}) {
  if (!gallery || !visitor || !isDevelopmentFaceSearchGallery(gallery)) return;
  if (process.env.FACE_SEARCH_LOCAL_ENABLED !== "true") return;
  const authorizationRef = process.env.FACE_SEARCH_LOCAL_AUTHORIZATION_REF;
  const galleryAuthorizationRef =
    process.env.FACE_SEARCH_LOCAL_GALLERY_AUTHORIZATION_REF;
  if (!authorizationRef || !galleryAuthorizationRef) return;
  const participantId = `dev-participant-${visitor.id}`;
  await registerDevelopmentGallery(gallery.id, galleryAuthorizationRef);
  await registerDevelopmentParticipant(participantId, authorizationRef);
  const granted = await grantDevelopmentConsent(
    gallery.id,
    participantId,
    FACE_SEARCH_NOTICE_VERSION,
  );
  await prisma.galleryFaceSearchConsent.updateMany({
    where: { galleryId: gallery.id, visitorId: visitor.id, active: true },
    data: { active: false, withdrawnAt: new Date() },
  });
  await prisma.galleryFaceSearchConsent.create({
    data: {
      galleryId: gallery.id,
      visitorId: visitor.id,
      participantId,
      developmentConsentId: granted.consent_id,
      authorizationRef,
      noticeVersion: FACE_SEARCH_NOTICE_VERSION,
    },
  });
}

export async function withdrawDevelopmentConsent(consentId) {
  return request(
    `/development/consent/${encodeURIComponent(consentId)}/withdraw`,
    { method: "POST" },
  );
}

export async function searchDevelopmentGallery({
  galleryId,
  participantId,
  consentId,
  bytes,
}) {
  const body = JSON.stringify({
    participant_id: participantId,
    consent_id: consentId,
    selfie_base64: Buffer.from(bytes).toString("base64"),
    model_id: "sface",
    model_version: "2021dec",
    threshold: 0.363,
  });
  return request(
    `/development/galleries/${encodeURIComponent(galleryId)}/search`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body },
  );
}
