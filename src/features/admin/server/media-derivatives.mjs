import { createHash } from "node:crypto";

import sharp from "sharp";

import {
  deleteFile,
  downloadFile,
  objectExists,
  uploadFile,
} from "../../../lib/storage/index.js";
import { applyWatermark } from "./watermark-image.mjs";

const VARIANTS = Object.freeze({
  thumbnail: {
    derivativeType: "THUMBNAIL",
    filename: "thumbnail.webp",
    width: 480,
    quality: 65,
  },
  medium: {
    derivativeType: "GALLERY",
    filename: "gallery.webp",
    width: 960,
    quality: 80,
  },
});

const FAILED_RETRY_DELAY_MS = 5 * 60 * 1000;
const VERSION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export function parseMediaVariant(value) {
  if (value === undefined || value === null || value === "") return "original";
  if (value === "original" || value in VARIANTS) return value;
  return null;
}

export function getMediaVariantRecord(media, variant = "original") {
  const activeVersion = media?.versions?.find((version) => version.isActive);

  if (variant === "original") {
    return {
      storageKey: activeVersion?.originalObjectKey || media?.storageKey,
      storageProvider: media?.storageProvider,
      mimeType: media?.mimeType,
      sizeBytes: media?.sizeBytes,
      sha256: null,
      fallback: false,
    };
  }

  const derivativeType = VARIANTS[variant].derivativeType;
  const derivative = activeVersion?.derivatives?.find(
    (candidate) =>
      candidate.derivativeType === derivativeType &&
      candidate.processingStatus === "READY",
  );

  if (!derivative) return null;

  return {
    storageKey: derivative.objectKey,
    storageProvider: media.storageProvider,
    mimeType: `image/${derivative.format}`,
    sizeBytes: derivative.sizeBytes,
    sha256: derivative.sha256,
    fallback: false,
  };
}

function derivativeKey({ galleryId, mediaId, versionId, filename }) {
  return `galleries/${galleryId}/${mediaId}/versions/${versionId}/${filename}`;
}

async function readBody(body) {
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body);
  if (body instanceof Blob) return Buffer.from(await body.arrayBuffer());

  const chunks = [];
  let size = 0;
  for await (const chunk of body) {
    const buffer = Buffer.from(chunk);
    size += buffer.length;
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, size);
}

async function inspectImage(bytes) {
  const image = sharp(bytes, { failOn: "error" }).rotate();
  const metadata = await image.metadata();
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return {
    width: metadata.width ?? null,
    height: metadata.height ?? null,
    format: metadata.format || "jpeg",
    sizeBytes: bytes.length,
    sha256,
  };
}

async function createBuffers(bytes, watermarkBytes = null, watermarkOptions = {}) {
  const source = sharp(bytes, { failOn: "error" }).rotate();
  const results = {};

  for (const [variant, config] of Object.entries(VARIANTS)) {
    const result = await source
      .clone()
      .resize({
        width: config.width,
        height: config.width,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: config.quality })
      .toBuffer({ resolveWithObject: true });

    const body = watermarkBytes
      ? await applyWatermark(result.data, watermarkBytes, watermarkOptions)
      : result.data;
    results[variant] = {
      body,
      width: result.info.width,
      height: result.info.height,
      sizeBytes: body.length,
      sha256: createHash("sha256").update(body).digest("hex"),
    };
  }

  return results;
}

async function lockMedia(tx, mediaId) {
  if (typeof tx.$executeRaw === "function") {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${mediaId}))`;
  }
}

async function prepareVersion({ prisma, mediaId, originalObjectKey }) {
  return prisma.$transaction(async (tx) => {
    await lockMedia(tx, mediaId);

    const existing = await tx.mediaVersion.findFirst({
      where: { mediaId, originalObjectKey },
      orderBy: { versionNumber: "desc" },
    });
    if (existing) return existing;

    const active = await tx.mediaVersion.findFirst({
      where: { mediaId, isActive: true },
      orderBy: { versionNumber: "desc" },
      select: { id: true },
    });
    const latest = await tx.mediaVersion.aggregate({
      where: { mediaId },
      _max: { versionNumber: true },
    });

    return tx.mediaVersion.create({
      data: {
        mediaId,
        predecessorVersionId: active?.id || null,
        originalObjectKey,
        versionNumber: (latest._max.versionNumber || 0) + 1,
        processingSummary: "PROCESSING",
        publicationStatus: "UNPUBLISHED",
      },
    });
  });
}

async function ensureDerivativeRows({ prisma, version, media, original }) {
  const rows = [];
  rows.push(
    await prisma.mediaDerivative.upsert({
      where: {
        mediaVersionId_derivativeType: {
          mediaVersionId: version.id,
          derivativeType: "ORIGINAL",
        },
      },
      create: {
        mediaVersionId: version.id,
        derivativeType: "ORIGINAL",
        objectKey: version.originalObjectKey,
        format: original.format,
        width: original.width,
        height: original.height,
        sizeBytes: original.sizeBytes,
        sha256: original.sha256,
        processingStatus: "READY",
      },
      update: {
        objectKey: version.originalObjectKey,
        format: original.format,
        width: original.width,
        height: original.height,
        sizeBytes: original.sizeBytes,
        sha256: original.sha256,
      },
    }),
  );

  for (const config of Object.values(VARIANTS)) {
    rows.push(
      await prisma.mediaDerivative.upsert({
        where: {
          mediaVersionId_derivativeType: {
            mediaVersionId: version.id,
            derivativeType: config.derivativeType,
          },
        },
        create: {
          mediaVersionId: version.id,
          derivativeType: config.derivativeType,
          objectKey: derivativeKey({
            galleryId: media.galleryId,
            mediaId: media.id,
            versionId: version.id,
            filename: config.filename,
          }),
          format: "webp",
          processingStatus: "QUEUED",
        },
        update: {},
      }),
    );
  }
  return rows;
}

function canRetry(row, now) {
  return (
    !row ||
    row.processingStatus !== "FAILED" ||
    now.getTime() - new Date(row.updatedAt).getTime() >= FAILED_RETRY_DELAY_MS
  );
}

async function finalizeVersion({
  prisma,
  versionId,
  previousVersionId,
  results,
}) {
  return prisma.$transaction(async (tx) => {
    if (previousVersionId && previousVersionId !== versionId) {
      await tx.mediaVersion.update({
        where: { id: previousVersionId },
        data: {
          isActive: false,
          publicationStatus: "UNPUBLISHED",
          replacedAt: new Date(),
          retentionUntil: new Date(Date.now() + VERSION_RETENTION_MS),
        },
      });
    }

    for (const result of results) {
      await tx.mediaDerivative.update({
        where: { id: result.id },
        data: {
          objectKey: result.objectKey,
          format: result.format,
          width: result.width,
          height: result.height,
          sizeBytes: result.sizeBytes,
          sha256: result.sha256,
          processingStatus: "READY",
          failureDetails: null,
        },
      });
    }

    return tx.mediaVersion.update({
      where: { id: versionId },
      data: {
        isActive: true,
        processingSummary: "READY",
        publicationStatus: "PUBLISHED",
      },
    });
  });
}

async function markFailed({ prisma, versionId, derivativeIds, error }) {
  await prisma.$transaction(async (tx) => {
    await tx.mediaDerivative.updateMany({
      where: {
        id: { in: derivativeIds },
        derivativeType: { not: "ORIGINAL" },
      },
      data: {
        processingStatus: "FAILED",
        failureDetails: String(
          error?.message || "Derivative generation failed",
        ).slice(0, 500),
      },
    });
    await tx.mediaVersion.update({
      where: { id: versionId },
      data: { processingSummary: "FAILED" },
    });
  });
}

export async function ensureMediaDerivatives({
  prisma,
  media,
  originalBytes,
  originalObjectKey = media.storageKey,
  storageProvider = media.storageProvider,
}) {
  if (!media?.id || !media?.galleryId) {
    throw new TypeError("Media ID and gallery ID are required.");
  }
  if (!prisma?.mediaVersion || !prisma?.mediaDerivative) {
    throw new Error("Media derivative schema is unavailable.");
  }

  const bytes = originalBytes
    ? Buffer.from(originalBytes)
    : await readBody(await downloadFile(originalObjectKey, storageProvider));
  const original = await inspectImage(bytes);
  const gallery = await prisma.gallery.findUnique({
    where: { id: media.galleryId },
    select: { watermarkAsset: true },
  });
  if (!gallery) throw new Error("Gallery not found for derivative processing.");
  const watermark = gallery.watermarkAsset;
  const watermarkBytes = watermark
    ? await readBody(
        await downloadFile(watermark.storageKey, watermark.storageProvider),
      )
    : null;
  const version = await prepareVersion({
    prisma,
    mediaId: media.id,
    originalObjectKey,
  });
  const previousVersionId = version.predecessorVersionId;
  const rows = await ensureDerivativeRows({ prisma, version, media, original });
  const now = new Date();
  const rowByType = new Map(rows.map((row) => [row.derivativeType, row]));
  const results = [
    {
      ...rowByType.get("ORIGINAL"),
      format: original.format,
      width: original.width,
      height: original.height,
      sizeBytes: original.sizeBytes,
      sha256: original.sha256,
    },
  ];

  try {
    const buffers = await createBuffers(bytes, watermarkBytes, watermark || {});
    for (const [variant, generated] of Object.entries(buffers)) {
      const config = VARIANTS[variant];
      const row = rowByType.get(config.derivativeType);
      if (!canRetry(row, now)) {
        throw new Error(`Derivative ${variant} is temporarily unavailable.`);
      }

      const exists =
        row.processingStatus === "READY" &&
        (await objectExists(row.objectKey, storageProvider));
      if (!exists) {
        await uploadFile(
          {
            key: row.objectKey,
            body: generated.body,
            contentType: "image/webp",
            galleryId: media.galleryId,
            mediaId: media.id,
          },
          storageProvider,
        );
      }
      results.push({
        ...row,
        format: "webp",
        width: generated.width,
        height: generated.height,
        sizeBytes: generated.sizeBytes,
        sha256: generated.sha256,
      });
    }
    return await finalizeVersion({
      prisma,
      versionId: version.id,
      previousVersionId,
      results,
    });
  } catch (error) {
    await markFailed({
      prisma,
      versionId: version.id,
      derivativeIds: rows.map((row) => row.id),
      error,
    });
    throw error;
  }
}

export async function readMediaVariant({ prisma, media, variant }) {
  if (!media?.id || !media?.galleryId) {
    throw new TypeError("Media ID and gallery ID are required.");
  }
  const selected = getMediaVariantRecord(media, variant);
  if (selected || variant === "original") return selected;

  try {
    await ensureMediaDerivatives({ prisma, media });
  } catch (error) {
    console.error(
      "Media derivative unavailable.",
      error?.code || error?.name || "unknown",
    );
  }

  const refreshed = await prisma.galleryMedia.findFirst({
    where: { id: media.id, galleryId: media.galleryId },
    include: {
      versions: {
        where: { isActive: true },
        include: { derivatives: true },
      },
    },
  });
  if (!refreshed) return null;
  const gallery = await prisma.gallery.findUnique({
    where: { id: media.galleryId },
    select: { watermarkAssetId: true },
  });
  return (
    getMediaVariantRecord(refreshed, variant) ||
    (gallery?.watermarkAssetId
      ? null
      : {
          ...getMediaVariantRecord(refreshed || media, "original"),
          fallback: true,
        })
  );
}

export async function cleanupMediaDerivatives(keys, storageProvider) {
  for (const key of [...new Set(keys.filter(Boolean))]) {
    await deleteFile(key, storageProvider);
  }
}
