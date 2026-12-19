import { createHash } from "node:crypto";

import { NextResponse } from "next/server";

import { getCurrentAdmin } from "@/features/admin/server/auth";
import { requireGalleryManagement } from "@/features/admin/server/gallery-authorization.mjs";
import { ensureMediaDerivatives } from "@/features/admin/server/media-derivatives.mjs";
import {
  recordMediaCreated,
  recordMediaReplaced,
} from "@/features/admin/server/media-lifecycle";
import { prisma } from "@/features/admin/server/prisma";
import { isDevelopmentFaceSearchGallery } from "@/features/private-gallery/server/development-face-eligibility.mjs";
import {
  indexDevelopmentMedia,
  normalizeDevelopmentImage,
  registerDevelopmentGallery,
  replaceDevelopmentMedia,
} from "@/features/private-gallery/server/face-search-client.mjs";
import { getMetadata, uploadFile } from "@/lib/storage";
import { isSameSiteOrigin } from "@/lib/url/is-same-origin";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 15 * 1024 * 1024;

function detectImageType(buffer) {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  )
    return "image/jpeg";

  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "image/png";

  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";

  if (
    buffer.length >= 6 &&
    ["GIF87a", "GIF89a"].includes(buffer.toString("ascii", 0, 6))
  )
    return "image/gif";

  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 4, 8) === "ftyp" &&
    ["avif", "avis"].includes(buffer.toString("ascii", 8, 12))
  )
    return "image/avif";

  return null;
}

export async function POST(request, { params }) {
  const admin = await getCurrentAdmin();

  if (!admin) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  // Reject cross-origin browser submissions.
  if (!isSameSiteOrigin(request.headers.get("origin"))) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  }

  const { id: galleryId } = await params;
  const access = await requireGalleryManagement(prisma, admin, galleryId);
  if (access.error) return NextResponse.json({ error: access.error }, { status: access.status });

  const gallery = await prisma.gallery.findUnique({
    where: { id: galleryId },
    select: { id: true, accessMode: true },
  });

  if (!gallery) {
    return NextResponse.json({ error: "Gallery not found." }, { status: 404 });
  }

  const contentLength = Number(request.headers.get("content-length") || 0);

  if (contentLength > MAX_FILE_SIZE + 1024 * 1024) {
    return NextResponse.json(
      { error: "Upload request is too large." },
      { status: 413 },
    );
  }

  let formData;

  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Invalid upload request." },
      { status: 400 },
    );
  }

  const file = formData.get("file");
  const requestedMediaId = formData.get("mediaId");
  const replacementMediaId = formData.get("replaceMediaId");

  if (!file || typeof file.arrayBuffer !== "function") {
    return NextResponse.json(
      { error: "Select an image to upload." },
      { status: 400 },
    );
  }

  const replacementRequested =
    typeof replacementMediaId === "string" && replacementMediaId.length > 0;
  const uploadId = replacementRequested ? replacementMediaId : requestedMediaId;
  if (
    typeof uploadId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      uploadId,
    )
  ) {
    return NextResponse.json({ error: "Invalid upload ID." }, { status: 400 });
  }

  if (file.size === 0 || file.size > MAX_FILE_SIZE) {
    return NextResponse.json(
      { error: "Image must be between 1 byte and 15 MB." },
      { status: 400 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const mimeType = detectImageType(buffer);

  if (!mimeType) {
    return NextResponse.json(
      { error: "Unsupported or invalid image file." },
      { status: 400 },
    );
  }

  const replacing = replacementRequested;
  const mediaId = replacing ? replacementMediaId : requestedMediaId;
  const digest = createHash("sha256").update(buffer).digest("hex");
  const storageKey = replacing
    ? `galleries/${galleryId}/${mediaId}/revisions/${digest}`
    : `galleries/${galleryId}/${mediaId}`;

  try {
    let media = await prisma.galleryMedia.findUnique({
      where: { id: mediaId },
    });
    if (media && replacing) {
      if (media.galleryId !== galleryId || media.storageStatus === "DELETING") {
        return NextResponse.json(
          { error: "Media is unavailable for replacement." },
          { status: 409 },
        );
      }
    } else if (media) {
      if (
        media.galleryId !== galleryId ||
        media.storageProvider !== "LOCAL_POSTGRES" ||
        media.storageKey !== storageKey ||
        media.mimeType !== mimeType ||
        media.sizeBytes !== buffer.length ||
        media.storageStatus === "DELETING" ||
        (await prisma.mediaTrash.findUnique({
          where: { mediaId },
          select: { id: true },
        }))
      ) {
        return NextResponse.json(
          { error: "Upload ID is already in use." },
          { status: 409 },
        );
      }
      if (media.storageStatus === "READY") {
        const digest = createHash("sha256").update(buffer).digest("hex");
        try {
          const existing = await getMetadata(
            media.storageKey,
            media.storageProvider,
          );
          if (existing.sha256 !== digest || existing.contentType !== mimeType) {
            return NextResponse.json(
              { error: "Upload ID is already in use." },
              { status: 409 },
            );
          }
          return NextResponse.json({ success: true, idempotent: true, media });
        } catch (error) {
          if (error?.status !== 404) throw error;
        }
      }
    } else if (!replacing) {
      media = await prisma.$transaction(async (tx) => {
        const mediaCount = await tx.galleryMedia.count({
          where: { galleryId },
        });
        return tx.galleryMedia.create({
          data: {
            id: mediaId,
            galleryId,
            storageProvider: "LOCAL_POSTGRES",
            storageStatus: "PENDING",
            storageKey,
            altText: "Gallery photo",
            mimeType,
            sizeBytes: buffer.length,
            sortOrder: mediaCount,
            isCover: mediaCount === 0,
          },
        });
      });
    }
    if (replacing && !media) {
      return NextResponse.json({ error: "Media not found." }, { status: 404 });
    }

    const uploaded = await uploadFile(
      {
        key: storageKey,
        body: buffer,
        contentType: mimeType,
        galleryId,
        mediaId,
      },
      "LOCAL_POSTGRES",
    );
    const stored = await getMetadata(uploaded.key, uploaded.provider);
    if (stored.sizeBytes !== buffer.length || stored.sha256 !== digest) {
      throw new Error("Stored image verification failed.");
    }

    let derivativeWarning = null;
    try {
      await ensureMediaDerivatives({
        prisma,
        media,
        originalBytes: buffer,
        originalObjectKey: storageKey,
        storageProvider: uploaded.provider,
      });
    } catch (error) {
      derivativeWarning =
        "Photo uploaded; preview processing is pending retry.";
      console.error(
        "Derivative processing failed.",
        error?.code || error?.name || "unknown",
      );
    }

    let indexingResult = null;

    media = await prisma.$transaction(async (tx) => {
      const ready = await tx.galleryMedia.update({
        where: { id: mediaId },
        data: {
          storageStatus: "READY",
          mimeType,
          sizeBytes: buffer.length,
        },
      });
      if (replacing) {
        await recordMediaReplaced(tx, galleryId, mediaId);
      } else if (
        !(await tx.mediaLifecycle.findUnique({ where: { mediaId } }))
      ) {
        await recordMediaCreated(tx, galleryId, mediaId);
      }
      await tx.adminAuditEvent.create({
        data: {
          adminId: admin.id,
          action: replacing ? "gallery.media.replace" : "gallery.media.upload",
          targetId: mediaId,
          metadata: {
            galleryId,
            mimeType,
            sizeBytes: buffer.length,
            replacing,
          },
        },
      });
      return ready;
    });

    if (isDevelopmentFaceSearchGallery(gallery)) {
      const galleryAuthorizationRef =
        process.env.FACE_SEARCH_LOCAL_GALLERY_AUTHORIZATION_REF;
      const participantId = process.env.FACE_SEARCH_LOCAL_PARTICIPANT_ID;
      if (participantId && galleryAuthorizationRef) {
        const lifecycle = await prisma.mediaLifecycle.findUnique({
          where: { mediaId },
          select: { revision: true, deleted: true },
        });
        if (lifecycle && !lifecycle.deleted) {
          await registerDevelopmentGallery(galleryId, galleryAuthorizationRef);
          const mapping = await prisma.developmentMediaMapping.upsert({
            where: { galleryId_mediaId: { galleryId, mediaId } },
            create: {
              galleryId,
              pythonGalleryId: galleryId,
              mediaId,
              pythonMediaId: `dev-${mediaId}`,
              mediaRevision: lifecycle.revision,
              indexingStatus: "PENDING",
              modelId: "sface",
              modelVersion: "2021dec",
            },
            update: {
              mediaRevision: lifecycle.revision,
              indexingStatus: "PENDING",
              lastError: null,
            },
          });
          try {
            const indexed = replacing
              ? await replaceDevelopmentMedia({
                  galleryId,
                  mediaId: mapping.pythonMediaId,
                  revision: lifecycle.revision,
                  participantId,
                  authorizationRef: galleryAuthorizationRef,
                  bytes: await normalizeDevelopmentImage(buffer),
                })
              : await indexDevelopmentMedia({
                  galleryId,
                  mediaId: mapping.pythonMediaId,
                  revision: lifecycle.revision,
                  participantId,
                  authorizationRef: galleryAuthorizationRef,
                  bytes: await normalizeDevelopmentImage(buffer),
                });
            await prisma.developmentMediaMapping.update({
              where: { id: mapping.id },
              data: {
                indexingStatus: ["succeeded", "replaced"].includes(
                  indexed.status,
                )
                  ? "INDEXED"
                  : "FAILED",
                pythonJobId: indexed.job_id || null,
                lastError: ["succeeded", "replaced"].includes(indexed.status)
                  ? null
                  : indexed.status,
              },
            });
            indexingResult = {
              status: indexed.status,
              jobId: indexed.job_id || null,
              faceCount: indexed.face_count ?? 0,
            };
          } catch (error) {
            await prisma.developmentMediaMapping.update({
              where: { id: mapping.id },
              data: {
                indexingStatus: "FAILED",
                lastError: error.message || "indexing failed",
              },
            });
            indexingResult = {
              status: "failed",
              error: error.message || "indexing failed",
            };
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      ...(derivativeWarning ? { warning: derivativeWarning } : {}),
      media: {
        id: media.id,
        altText: media.altText,
        mimeType: media.mimeType,
        sizeBytes: media.sizeBytes,
        isCover: media.isCover,
        replaced: replacing,
        ...(indexingResult ? { indexing: indexingResult } : {}),
      },
    });
  } catch (error) {
    if (error?.status === 409) {
      return NextResponse.json(
        { error: "Upload ID is already in use." },
        { status: 409 },
      );
    }
    console.error(
      "Gallery upload failed.",
      error?.code || error?.name || "unknown",
    );

    return NextResponse.json(
      {
        error:
          "Photo upload is pending. Retry the same upload to resume safely.",
      },
      { status: 503, headers: { "Retry-After": "2" } },
    );
  }
}
