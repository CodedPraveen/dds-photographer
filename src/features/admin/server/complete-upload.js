import "server-only";

import {
  downloadFile,
  getMetadata,
  objectExists,
} from "../../../lib/storage/index.js";
import { ensureMediaDerivatives } from "./media-derivatives.mjs";
import { recordMediaCreated } from "./media-lifecycle.js";
import { verifyUploadedObject } from "./upload-verification.js";

const MAX_ORIGINAL_SIZE = 50 * 1024 * 1024;

async function readWebStream(stream, expectedSize) {
  const chunks = [];
  let length = 0;
  for await (const chunk of stream) {
    length += chunk.byteLength;
    if (length > expectedSize)
      throw new Error("Uploaded object exceeds its declared size.");
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export async function completeUpload({
  sessionId,
  fileId,
  multipart = false,
  dependencies = {},
}) {
  const auth =
    dependencies.getCurrentAdmin && dependencies.audit
      ? null
      : await import("./auth.js");
  const database = dependencies.prisma ? null : await import("./prisma.js");
  const storage =
    dependencies.objectExists &&
    dependencies.getMetadata &&
    dependencies.downloadFile
      ? null
      : await import("../../../lib/storage/index.js");
  const getAdmin = dependencies.getCurrentAdmin || auth.getCurrentAdmin;
  const db = dependencies.prisma || database.prisma;
  const exists =
    dependencies.objectExists || ((key) => storage.objectExists(key, "R2"));
  const metadata =
    dependencies.getMetadata || ((key) => storage.getMetadata(key, "R2"));
  const download =
    dependencies.downloadFile || ((key) => storage.downloadFile(key, "R2"));
  const writeAudit = dependencies.audit || auth.audit;
  const lock =
    dependencies.lock ||
    (async (tx, id) =>
      tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))`);
  const generateDerivatives =
    dependencies.generateDerivatives || ensureMediaDerivatives;

  const admin = await getAdmin();
  if (!admin || admin.isActive === false)
    return { error: "Unauthorized.", status: 401 };

  const session = await db.uploadSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      adminId: true,
      galleryId: true,
      status: true,
      expiresAt: true,
    },
  });
  if (!session || session.adminId !== admin.id)
    return { error: "Unauthorized.", status: 401 };
  if (session.status !== "ACTIVE" || session.expiresAt <= new Date())
    return { error: "Upload session is expired or inactive.", status: 409 };

  const file = await db.uploadFile.findUnique({
    where: { id: fileId },
    select: {
      id: true,
      uploadSessionId: true,
      originalFilename: true,
      sizeBytes: true,
      sha256: true,
      uploadMode: true,
      r2ObjectKey: true,
      status: true,
      verificationStatus: true,
    },
  });
  if (
    !file ||
    file.uploadSessionId !== session.id ||
    file.uploadMode !== (multipart ? "MULTIPART" : "SINGLE") ||
    (multipart && !["UPLOADED", "VERIFIED"].includes(file.status))
  )
    return { error: "Upload file not found.", status: 404 };

  if (file.status === "VERIFIED" && file.verificationStatus === "VERIFIED") {
    const existing = await db.galleryMedia.findFirst({
      where: { galleryId: session.galleryId, storageKey: file.r2ObjectKey },
      select: {
        id: true,
        galleryId: true,
        storageKey: true,
        storageProvider: true,
        mimeType: true,
        sizeBytes: true,
        width: true,
        height: true,
      },
    });
    if (existing) {
      const derivativeModelsAvailable = db.mediaVersion && db.mediaDerivative;
      if (dependencies.generateDerivatives || derivativeModelsAvailable) {
        try {
          await generateDerivatives({ prisma: db, media: existing });
        } catch (error) {
          console.error(
            "Derivative processing failed.",
            error?.code || error?.name || "unknown",
          );
        }
      }
      return { success: true, idempotent: true, media: existing };
    }
  }

  if (!(await exists(file.r2ObjectKey)))
    return { error: "Uploaded object was not found.", status: 400 };
  const head = await metadata(file.r2ObjectKey);
  if (
    !head ||
    !Number.isInteger(head.sizeBytes) ||
    head.sizeBytes !== file.sizeBytes ||
    head.sizeBytes > MAX_ORIGINAL_SIZE
  )
    return { error: "Uploaded object size is invalid.", status: 400 };

  let bytes;
  try {
    bytes = await readWebStream(
      await download(file.r2ObjectKey),
      file.sizeBytes,
    );
  } catch {
    return { error: "Uploaded object could not be read.", status: 400 };
  }
  let verified;
  try {
    verified = await verifyUploadedObject({
      bytes,
      expectedSize: file.sizeBytes,
      expectedSha256: file.sha256,
    });
  } catch (error) {
    return { error: error.message, status: 400 };
  }

  const result = await db.$transaction(async (tx) => {
    await lock(tx, file.id);
    if (multipart) {
      const active = await tx.uploadSession.findFirst({
        where: {
          id: sessionId,
          adminId: admin.id,
          status: "ACTIVE",
          expiresAt: { gt: new Date() },
        },
        select: { id: true },
      });
      if (!active) return null;
    }
    const current = await tx.uploadFile.findUnique({
      where: { id: file.id },
      select: { status: true, verificationStatus: true },
    });
    const isVerified =
      current?.status === "VERIFIED" &&
      current?.verificationStatus === "VERIFIED";
    if (isVerified) {
      const verifiedMedia = await tx.galleryMedia.findFirst({
        where: { galleryId: session.galleryId, storageKey: file.r2ObjectKey },
        select: {
          id: true,
          galleryId: true,
          storageProvider: true,
          storageKey: true,
          mimeType: true,
          sizeBytes: true,
          width: true,
          height: true,
        },
      });
      if (verifiedMedia) return verifiedMedia;
    }
    const existing = await tx.galleryMedia.findFirst({
      where: { galleryId: session.galleryId, storageKey: file.r2ObjectKey },
      select: {
        id: true,
        galleryId: true,
        storageProvider: true,
        storageKey: true,
        mimeType: true,
        sizeBytes: true,
        width: true,
        height: true,
      },
    });
    if (existing) {
      await tx.uploadFile.update({
        where: { id: file.id },
        data: {
          status: "VERIFIED",
          verificationStatus: "VERIFIED",
          completedAt: new Date(),
        },
      });
      return existing;
    }
    const mediaCount = await tx.galleryMedia.count({
      where: { galleryId: session.galleryId },
    });
    const media = await tx.galleryMedia.create({
      data: {
        galleryId: session.galleryId,
        storageProvider: "R2",
        storageKey: file.r2ObjectKey,
        altText: file.originalFilename,
        mimeType: "image/jpeg",
        sizeBytes: verified.sizeBytes,
        width: verified.width,
        height: verified.height,
        sortOrder: mediaCount,
        isCover: mediaCount === 0,
      },
      select: {
        id: true,
        galleryId: true,
        storageProvider: true,
        storageKey: true,
        mimeType: true,
        sizeBytes: true,
        width: true,
        height: true,
      },
    });
    await recordMediaCreated(tx, session.galleryId, media.id);
    await tx.uploadFile.update({
      where: { id: file.id },
      data: {
        status: "VERIFIED",
        verificationStatus: "VERIFIED",
        completedAt: new Date(),
      },
    });
    return media;
  });
  if (!result)
    return { error: "Upload session is expired or inactive.", status: 409 };

  const derivativeModelsAvailable = db.mediaVersion && db.mediaDerivative;
  if (dependencies.generateDerivatives || derivativeModelsAvailable) {
    try {
      await generateDerivatives({
        prisma: db,
        media: result,
        originalObjectKey: result.storageKey,
        storageProvider: result.storageProvider,
        originalBytes: bytes,
      });
    } catch (error) {
      console.error(
        "Derivative processing failed.",
        error?.code || error?.name || "unknown",
      );
    }
  }

  await writeAudit(admin.id, "upload.file.verify", file.id, {
    sessionId,
    galleryId: session.galleryId,
    sizeBytes: verified.sizeBytes,
    sha256: verified.sha256,
  });
  return { success: true, idempotent: false, media: result };
}
