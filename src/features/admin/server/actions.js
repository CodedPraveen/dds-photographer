"use server";

import argon2 from "argon2";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createGalleryLinkToken } from "@/features/private-gallery/server/gallery-access";
import { createGalleryPin } from "@/features/private-gallery/server/gallery-pin.mjs";
import { deleteFile } from "@/lib/storage";

import {
  audit,
  createAdminSession,
  getAdminTotpSecret,
  getCurrentAdmin,
  hashPassword,
  revokeCurrentSession,
  verifyPassword,
} from "./auth";
import { deleteGalleryMedia } from "./delete-gallery-media";
import { assertCanManageGallery } from "./gallery-authorization.mjs";
import { createGalleryWithWatermarkSnapshot } from "./gallery-watermark-snapshot.mjs";
import {
  authenticateAdmin,
  establishAdminSession,
  normalizeLoginEmail,
} from "./login-auth.mjs";
import { prisma } from "./prisma";
import {
  checkLoginRateLimit,
  clearLoginFailures,
  recordFailedLogin,
} from "./rate-limit.mjs";
import { verifyTotp } from "./totp.mjs";

export async function login(_previous, formData) {
  const email = normalizeLoginEmail(formData.get("email"));
  const password = String(formData.get("password") || "");
  const code = String(formData.get("code") || "");
  const rateKey = email || "unknown";
  if (!(await checkLoginRateLimit(prisma, rateKey)).allowed)
    return { error: "Too many attempts. Please try again later." };
  const authentication = await authenticateAdmin({
    prisma,
    email,
    password,
    code,
    verifyPassword,
    getAdminTotpSecret,
    verifyTotp,
  });
  if (!authentication.ok) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("Admin login rejected.", { reason: authentication.reason });
    }
    await recordFailedLogin(prisma, rateKey);
    return { error: "Invalid sign-in details." };
  }
  await clearLoginFailures(prisma, rateKey);
  await establishAdminSession({
    admin: authentication.admin,
    createAdminSession,
    audit,
  });
  redirect("/admin");
}

export async function logout() {
  const admin = await getCurrentAdmin();
  if (admin) await audit(admin.id, "admin.logout", null, null);
  await revokeCurrentSession();
  redirect("/admin/login");
}

export async function changePassword(_previous, formData) {
  const admin = await getCurrentAdmin();
  if (!admin) return { error: "Unauthorized." };
  const current = String(formData.get("currentPassword") || "");
  const next = String(formData.get("newPassword") || "");
  const confirmation = String(formData.get("confirmPassword") || "");
  if (!(await verifyPassword(admin.passwordHash, current)))
    return { error: "Current password is incorrect." };
  if (next.length < 12)
    return { error: "New password must be at least 12 characters." };
  if (next !== confirmation) return { error: "New passwords do not match." };
  await prisma.$transaction(async (tx) => {
    await tx.adminUser.update({
      where: { id: admin.id },
      data: { passwordHash: await hashPassword(next) },
    });
    await tx.adminSession.updateMany({
      where: { adminId: admin.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.adminAuditEvent.create({
      data: {
        adminId: admin.id,
        action: "admin.password_change",
        targetId: admin.id,
      },
    });
  });
  return { success: "Password changed. Sign in again." };
}

const allowedModes = [
  "FULL_ACCESS",
  "FACE_SEARCH",
  "PHOTO_SELECTION",
  "VIP_FACE_SEARCH",
];

export async function createGallery(formData) {
  const admin = await getCurrentAdmin();
  if (!admin) return { error: "Unauthorized." };

  const title = String(formData.get("title") || "").trim();
  const accessMode = String(formData.get("accessMode") || "FACE_SEARCH");
  const pin = String(formData.get("pin") || "").trim();

  if (!title || title.length > 160) {
    return { error: "Enter a gallery title up to 160 characters." };
  }

  if (!allowedModes.includes(accessMode)) {
    return { error: "Invalid gallery access mode." };
  }
  if (!/^\d{6}$/.test(pin)) return { error: "Enter a six-digit gallery PIN." };

  const gallery = await prisma.$transaction(async (tx) => {
    return createGalleryWithWatermarkSnapshot(tx, { title, accessMode, createdByAdminId: admin.id, pinHash: await argon2.hash(pin, { type: argon2.argon2id }), pinUpdatedAt: new Date() });
  });

  await audit(admin.id, "gallery.create", gallery.id, null);
  await audit(admin.id, "gallery.pin.create", gallery.id, null);

  redirect(`/admin/galleries/${gallery.id}`);
}

export async function rotateGalleryPin(id, formData) {
  const admin = await getCurrentAdmin();
  if (!admin) return { error: "Unauthorized." };
  const ownedGallery = await prisma.gallery.findUnique({ where: { id }, select: { id: true, createdByAdminId: true } });
  if (!ownedGallery) return { error: "Gallery not found." };
  try { assertCanManageGallery(admin, ownedGallery); } catch (error) { return { error: error.message }; }
  const pin = String(formData.get("pin") || "").trim();
  if (!/^\d{6}$/.test(pin)) return { error: "Enter a six-digit gallery PIN." };
  await createGalleryPin({ galleryId: id, pin, adminId: admin.id, rotate: true });
  revalidatePath(`/admin/galleries/${id}`);
  return { success: "Gallery PIN rotated. Store the new PIN securely." };
}

export async function updateGallery(id, formData) {
  const admin = await getCurrentAdmin();
  if (!admin) return { error: "Unauthorized." };
  const ownedGallery = await prisma.gallery.findUnique({ where: { id }, select: { id: true, createdByAdminId: true } });
  if (!ownedGallery) return { error: "Gallery not found." };
  try { assertCanManageGallery(admin, ownedGallery); } catch (error) { return { error: error.message }; }

  const title = String(formData.get("title") || "").trim();
  const accessMode = String(formData.get("accessMode") || "");
  const bannerMediaId = String(formData.get("bannerMediaId") || "").trim();

  if (!title || title.length > 160) {
    return { error: "Enter a gallery title up to 160 characters." };
  }

  if (!allowedModes.includes(accessMode)) {
    return { error: "Invalid gallery access mode." };
  }

  const gallery = await prisma.$transaction(async (tx) => {
    const updatedGallery = await tx.gallery.update({
      where: { id },
      data: {
        title,
        accessMode,
        isActive: formData.get("isActive") === "on",
      },
    });
    if (!bannerMediaId) return updatedGallery;
    const banner = await tx.galleryMedia.findFirst({
      where: {
        id: bannerMediaId,
        galleryId: id,
        storageStatus: "READY",
        trash: null,
      },
      select: { id: true },
    });
    if (!banner) return null;
    await tx.galleryMedia.updateMany({
      where: { galleryId: id, isCover: true },
      data: { isCover: false },
    });
    await tx.galleryMedia.update({
      where: { id: banner.id },
      data: { isCover: true },
    });
    return updatedGallery;
  });
  if (!gallery) return { error: "Select a valid ready banner image." };

  await audit(admin.id, "gallery.update", gallery.id, null);

  redirect(`/admin/galleries/${id}`);
}

export async function revokeGallery(id) {
  const admin = await getCurrentAdmin();
  if (!admin) return { error: "Unauthorized." };
  const ownedGallery = await prisma.gallery.findUnique({ where: { id }, select: { id: true, createdByAdminId: true } });
  if (!ownedGallery) return { error: "Gallery not found." };
  try { assertCanManageGallery(admin, ownedGallery); } catch (error) { return { error: error.message }; }
  const gallery = await prisma.gallery.update({
    where: { id },
    data: { isActive: false, tokenVersion: { increment: 1 } },
  });
  await audit(admin.id, "gallery.revoke", gallery.id, null);
  revalidatePath(`/admin/galleries/${id}`);
  redirect(`/admin/galleries/${id}`);
}

export async function deleteGallery(id) {
  const admin = await getCurrentAdmin();
  if (!admin) return { error: "Unauthorized." };

  const gallery = await prisma.gallery.findUnique({
    where: { id },
    select: {
      id: true,
      createdByAdminId: true,
      isActive: true,
      media: { select: { id: true } },
    },
  });
  if (!gallery) return { error: "Gallery not found." };
  try { assertCanManageGallery(admin, gallery); } catch (error) { return { error: error.message }; }

  if (gallery.isActive) {
    await prisma.gallery.update({
      where: { id },
      data: { isActive: false, tokenVersion: { increment: 1 } },
    });
  }

  for (const media of gallery.media) {
    const result = await deleteGalleryMedia({
      prisma,
      adminId: admin.id,
      galleryId: id,
      mediaId: media.id,
      deleteObject: deleteFile,
    });
    if (result.status !== "complete") {
      revalidatePath(`/admin/galleries/${id}`);
      redirect(`/admin/galleries/${id}?delete=retry`);
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.gallery.delete({ where: { id } });
    await tx.adminAuditEvent.create({
      data: {
        adminId: admin.id,
        action: "gallery.delete",
        targetId: id,
      },
    });
  });
  revalidatePath("/admin/galleries");
  redirect("/admin/galleries");
}
