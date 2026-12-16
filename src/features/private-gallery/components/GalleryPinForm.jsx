"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button/Button";

import { submitGalleryPin } from "../server/actions";
import styles from "./PrivateGallery.module.css";

const INITIAL = { status: "idle", formError: "" };
export function GalleryPinForm({ token }) {
  const [state, action, pending] = useActionState(submitGalleryPin.bind(null, token), INITIAL);
  return <form action={action} className={styles.form}>
    <div className={styles.formIntro}><p className={styles.eyebrow}>Private gallery</p><h1 className={styles.entryHeading}>Enter your gallery PIN.</h1><p className={styles.introCopy}>Use the six-digit code shared by your photographer.</p></div>
    {state.formError ? <div className={styles.formError} role="alert">{state.formError}</div> : null}
    <label className={styles.label} htmlFor="gallery-pin">Gallery PIN</label>
    <input className={styles.input} id="gallery-pin" name="pin" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required disabled={pending} />
    <Button className={styles.submitButton} disabled={pending} type="submit">{pending ? "Checking PIN…" : "Continue"}</Button>
  </form>;
}
