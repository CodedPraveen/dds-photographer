import argon2 from "argon2";

export const GALLERY_PIN_POLICY = Object.freeze({
  length: 6,
  maxFailures: 5,
  windowSeconds: 10 * 60,
  lockoutSeconds: 15 * 60,
});

export function validateGalleryPin(pin) {
  return typeof pin === "string" && /^\d{6}$/.test(pin);
}

export async function hashGalleryPin(pin) {
  if (!validateGalleryPin(pin)) throw new Error("Gallery PIN must be six digits.");
  return argon2.hash(pin, { type: argon2.argon2id });
}
