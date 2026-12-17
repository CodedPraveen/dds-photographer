import "server-only";

import { prisma } from "../../admin/server/prisma.js";

export async function findGalleryById(galleryId) {
  return prisma.gallery.findUnique({
    where: { id: galleryId },
    include: {
      media: {
        where: {
          storageStatus: "READY",
          trash: null,
        },
        orderBy: { sortOrder: "asc" },
        include: {
          versions: {
            where: { isActive: true },
            include: { derivatives: true },
          },
        },
      },
    },
  });
}

export async function findGalleryPin(galleryId) {
  return prisma.gallery.findUnique({
    where: { id: galleryId },
    select: { id: true, pinHash: true },
  });
}

export async function findVisitorById(visitorId) {
  return prisma.galleryVisitor.findUnique({
    where: { id: visitorId },
  });
}

export async function upsertGalleryVisitor(galleryId, visitorData) {
  const consentedAt = new Date();

  return prisma.galleryVisitor.upsert({
    where: {
      galleryId_email: {
        galleryId,
        email: visitorData.email,
      },
    },
    update: {
      name: visitorData.name,
      mobile: visitorData.mobile,
      consent: true,
      consentedAt,
    },
    create: {
      galleryId,
      name: visitorData.name,
      mobile: visitorData.mobile,
      email: visitorData.email,
      consent: true,
      consentedAt,
    },
  });
}
