"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function StudioSettingsForm({ settings }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/settings/watermark", {
        method: "POST",
        body: new FormData(event.currentTarget),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Could not save watermark.");
      router.refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/settings/watermark", {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Could not remove watermark.");
      router.refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveBranding(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/settings/branding", {
        method: "POST",
        body: new FormData(event.currentTarget),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Could not save branding.");
      router.refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="admin-card admin-settings-card">
        <h2>Studio branding</h2>
        <p>Used on gallery share posters.</p>
        <form onSubmit={saveBranding} className="admin-settings-form mt-4">
          <label className="admin-settings-field">
            Studio name{" "}
            <input
              className="admin-input"
              name="displayName"
              defaultValue={settings?.displayName || "DDS Photographer"}
              maxLength={80}
              required
            />
          </label>
          <label className="admin-settings-field">
            Contact information{" "}
            <input
              className="admin-input"
              name="contactText"
              defaultValue={settings?.contactText || ""}
              maxLength={120}
            />
          </label>
          {settings?.logoObjectKey && (
            <div className="admin-settings-preview">
              <span>Current logo</span>
              <Image
                src="/api/admin/settings/branding/logo"
                alt="Current studio logo"
                width={160}
                height={90}
                unoptimized
              />
            </div>
          )}
          <label className="admin-settings-field">
            Studio logo (PNG or WebP){" "}
            <input
              className="admin-file-input"
              name="logo"
              type="file"
              accept="image/png,image/webp"
            />
          </label>
          <div className="admin-settings-actions">
            <button
              className="admin-primary-button"
              type="submit"
              disabled={busy}
            >
              Save branding
            </button>
          </div>
        </form>
      </section>
      <section className="admin-card admin-settings-card">
        <h2>Photographer watermark</h2>
        <p>
          New galleries snapshot the current watermark. Existing galleries keep
          their assigned version.
        </p>
        {settings?.currentWatermark && (
          <div className="admin-settings-preview mt-4">
            <span>Current watermark</span>
            <Image
              src="/api/admin/settings/watermark/preview"
              alt="Current photographer watermark"
              width={260}
              height={140}
              unoptimized
              style={{ objectFit: "contain", background: "#ddd" }}
            />
          </div>
        )}
        <form onSubmit={submit} className="admin-settings-form mt-4">
          <label className="admin-settings-field">
            Upload or replace watermark{" "}
            <input
              className="admin-file-input"
              name="watermark"
              type="file"
              accept="image/png,image/webp"
              required
              disabled={busy}
            />
          </label>
          <label className="admin-settings-field">
            Position
            <select className="admin-input" name="position" defaultValue={settings?.currentWatermark?.position || "top-right"}>
              {["top-left", "top-center", "top-right", "center-left", "center", "center-right", "bottom-left", "bottom-center", "bottom-right"].map((value) => <option key={value} value={value}>{value.replace("-", " ")}</option>)}
            </select>
          </label>
          <label className="admin-settings-field">
            Size <span>{settings?.currentWatermark?.scale || 24}% of photo width</span>
            <input className="admin-range" type="range" name="scale" min="8" max="60" defaultValue={settings?.currentWatermark?.scale || 24} />
          </label>
          <div className="admin-settings-actions">
            <button
              className="admin-primary-button"
              type="submit"
              disabled={busy}
            >
              Save watermark
            </button>
          </div>
        </form>
        {settings?.currentWatermark && (
          <div className="admin-settings-actions">
            <button
              className="admin-secondary-button"
              type="button"
              onClick={remove}
              disabled={busy}
            >
              Remove current watermark
            </button>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    </>
  );
}
