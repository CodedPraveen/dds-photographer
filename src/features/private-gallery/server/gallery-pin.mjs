import "server-only";

import { createHash } from "node:crypto";

import argon2 from "argon2";
import { cookies, headers } from "next/headers";

import { audit } from "@/features/admin/server/auth";
import { prisma } from "@/features/admin/server/prisma";

import { GALLERY_PIN_POLICY, hashGalleryPin, validateGalleryPin } from "./gallery-pin-policy.mjs";
import { findGalleryPin } from "./gallery-repository.js";
import { getGallerySigningSecret } from "./gallery-secret.js";
import { createSignedToken, readSignedToken } from "./secure-token.mjs";

export { GALLERY_PIN_POLICY, hashGalleryPin, validateGalleryPin } from "./gallery-pin-policy.mjs";
const PIN_COOKIE = "dds_gallery_pin";
const PIN_GRANT_SECONDS = 15 * 60;
const attempts = new Map();

function attemptKey(galleryId, address) {
  return `${galleryId}:${createHash("sha256").update(address || "unknown").digest("hex")}`;
}

async function requestAddress() {
  const value = (await headers()).get("x-forwarded-for") || (await headers()).get("x-real-ip");
  return value?.split(",")[0]?.trim() || "unknown";
}

async function grant(galleryId) {
  const now = Math.floor(Date.now() / 1000);
  return createSignedToken({ type: "gallery-pin", galleryId, expiresAt: now + PIN_GRANT_SECONDS }, await getGallerySigningSecret());
}

export async function isGalleryPinVerified(galleryId) {
  const token = (await cookies()).get(PIN_COOKIE)?.value;
  const payload = readSignedToken(token, await getGallerySigningSecret());
  return payload?.type === "gallery-pin" && payload.galleryId === galleryId && payload.expiresAt > Math.floor(Date.now() / 1000);
}

export async function verifyGalleryPin(galleryId, pin) {
  const now = Date.now();
  const key = attemptKey(galleryId, await requestAddress());
  const current = attempts.get(key);
  if (current && current.resetAt > now && current.failures >= GALLERY_PIN_POLICY.maxFailures) return { ok: false, code: "throttled" };
  if (!validateGalleryPin(pin)) return { ok: false, code: "invalid" };
  const record = await findGalleryPin(galleryId);
  const valid = Boolean(record?.pinHash) && await argon2.verify(record.pinHash, pin);
  if (!valid) {
    const next = current && current.resetAt > now ? current : { failures: 0, resetAt: now + GALLERY_PIN_POLICY.windowSeconds * 1000 };
    next.failures += 1;
    if (next.failures >= GALLERY_PIN_POLICY.maxFailures) next.resetAt = now + GALLERY_PIN_POLICY.lockoutSeconds * 1000;
    attempts.set(key, next);
    if (process.env.DATABASE_URL) await prisma.galleryErrorLog.create({ data: { galleryId, source: "gallery-pin", code: "pin_failure", route: "/gallery/[token]", status: 429 } }).catch(() => {});
    return { ok: false, code: next.failures >= GALLERY_PIN_POLICY.maxFailures ? "throttled" : "invalid" };
  }
  attempts.delete(key);
  const cookieStore = await cookies();
  cookieStore.set(PIN_COOKIE, await grant(galleryId), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/gallery", maxAge: PIN_GRANT_SECONDS });
  return { ok: true };
}

export async function createGalleryPin({ galleryId, pin, adminId, rotate = false }) {
  const pinHash = await hashGalleryPin(pin);
  await prisma.gallery.update({ where: { id: galleryId }, data: { pinHash, pinUpdatedAt: new Date() } });
  await audit(adminId, rotate ? "gallery.pin.rotate" : "gallery.pin.create", galleryId, null);
}
