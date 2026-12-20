"use server";

import { redirect } from "next/navigation";

import { prisma } from "@/features/admin/server/prisma";

import { validateGalleryEntry } from "../validation.mjs";
import { recordDevelopmentFaceSearchConsent } from "./face-search-client.mjs";
import { grantGalleryAccess, resolveGalleryToken } from "./gallery-access";
import { verifyGalleryPin } from "./gallery-pin.mjs";
import { upsertGalleryVisitor } from "./gallery-repository";

export async function submitGalleryPin(token, _previousState, formData) {
  const pin = String(formData.get("pin") || "").trim();
  const gallery = await resolveGalleryToken(token);
  if (!gallery) return { status: "error", formError: "This private gallery link is invalid or no longer available." };
  const result = await verifyGalleryPin(gallery.id, pin);
  if (!result.ok) return { status: "error", formError: result.code === "throttled" ? "Too many attempts. Please try again later." : "The PIN is incorrect. Please try again." };
  return { status: "success" };
}

export async function submitGalleryEntry(token, _previousState, formData) {
  const validation = validateGalleryEntry(formData);

  if (!validation.success) {
    return {
      status: "validation-error",
      fieldErrors: validation.fieldErrors,
      values: {
        name: validation.data.name,
        mobile: validation.data.mobile,
        email: validation.data.email,
      },
    };
  }

  let gallery;
  let visitor;

  try {
    gallery = await resolveGalleryToken(token);
    if (!gallery) {
      return {
        status: "invalid-gallery",
        formError:
          "This private gallery link is invalid or no longer available.",
        fieldErrors: {},
        values: validation.data,
      };
    }

    const { isGalleryPinVerified } = await import("./gallery-pin.mjs");
    if (gallery.pinHash && !(await isGalleryPinVerified(gallery.id))) {
      return { status: "pin-required", formError: "Enter the gallery PIN before continuing.", fieldErrors: {}, values: validation.data };
    }

    visitor = await upsertGalleryVisitor(gallery.id, validation.data);
    await grantGalleryAccess(gallery.id, visitor.id);
    // Gallery entry consent is the single combined consent for both gallery
    // access and the optional face-search flow.
    if (visitor.consent) {
      try {
        await recordDevelopmentFaceSearchConsent({ gallery, visitor, prisma });
      } catch {
        // Face-search opt-in is optional and must never block gallery access.
      }
    }
  } catch {
    return {
      status: "server-error",
      formError: "We could not open the gallery. Please try again.",
      fieldErrors: {},
      values: validation.data,
    };
  }

  redirect(`/gallery/${encodeURIComponent(token)}`);
}
