"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

function positionStyle(position) {
  const [vertical, horizontal] = position.split("-");
  return {
    [vertical === "top" ? "top" : vertical === "bottom" ? "bottom" : "top"]: vertical === "center" ? "50%" : "12px",
    [horizontal === "left" ? "left" : horizontal === "right" ? "right" : "left"]: horizontal === "center" ? "50%" : "12px",
    ...(vertical === "center" || horizontal === "center" ? { transform: `translate(${horizontal === "center" ? "-50%" : "0"}, ${vertical === "center" ? "-50%" : "0"})` } : {}),
  };
}

const ratioKey = (ratio) => ratio.replace(" / ", ":");
const DEFAULT_PRESETS = {
  "16:9": { position: "bottom-right", scale: 18 },
  "4:3": { position: "bottom-right", scale: 20 },
  "1:1": { position: "bottom-right", scale: 22 },
  "4:5": { position: "bottom-center", scale: 18 },
  "3:4": { position: "bottom-center", scale: 16 },
  "9:16": { position: "bottom-center", scale: 12 },
};

export default function StudioSettingsForm({ settings }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewFile, setPreviewFile] = useState(null);
  const savedPresets = settings?.currentWatermark?.presets || {};
  const initialPreset = { ...DEFAULT_PRESETS["16:9"], ...savedPresets["16:9"] };
  const [position, setPosition] = useState(initialPreset.position || settings?.currentWatermark?.position || "top-right");
  const [scale, setScale] = useState(initialPreset.scale || settings?.currentWatermark?.scale || 24);
  const [aspectRatio, setAspectRatio] = useState("16 / 9");
  const [presets, setPresets] = useState(() => Object.fromEntries(Object.entries(DEFAULT_PRESETS).map(([key, value]) => [key, { ...value, ...(savedPresets[key] || {}) }])));
  const selectedWatermarkUrl = useMemo(() => {
    if (previewFile) return URL.createObjectURL(previewFile);
    return settings?.currentWatermark ? "/api/admin/settings/watermark/preview" : null;
  }, [previewFile, settings?.currentWatermark]);

  useEffect(() => () => { if (selectedWatermarkUrl?.startsWith("blob:")) URL.revokeObjectURL(selectedWatermarkUrl); }, [selectedWatermarkUrl]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/settings/watermark", {
        method: "POST",
        body: new FormData(event.currentTarget),
      });
      const responseText = await response.text();
      let result = {};
      try { result = responseText ? JSON.parse(responseText) : {}; } catch { result = { error: "The server returned an invalid save response." }; }
      if (!response.ok)
        throw new Error(result.error || "Could not save watermark.");
      router.refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function handleWatermarkChange(event) {
    const file = event.target.files?.[0] || null;
    setPreviewFile(file);
  }

  function selectRatio(ratio) {
    const preset = presets[ratioKey(ratio)] || DEFAULT_PRESETS[ratioKey(ratio)];
    setAspectRatio(ratio);
    setPosition(preset.position);
    setScale(preset.scale);
  }

  function updatePreset(field, value) {
    setPresets((current) => ({ ...current, [ratioKey(aspectRatio)]: { ...(current[ratioKey(aspectRatio)] || {}), position: field === "position" ? value : position, scale: field === "scale" ? value : scale } }));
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
      <section className="admin-card admin-settings-card admin-settings-card-wide">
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
      <section className="admin-card admin-settings-card admin-settings-card-wide">
        <h2>Photographer watermark</h2>
        <p>
          New galleries snapshot the current watermark. Existing galleries keep
          their assigned version.
        </p>
        <div className="watermark-editor-layout">
        <div className="watermark-live-preview" aria-label="Watermark preview">
          <div className="watermark-preview-ratios" role="group" aria-label="Preview aspect ratio">
            {["16 / 9", "4 / 3", "1 / 1", "4 / 5", "3 / 4", "9 / 16"].map((ratio) => <button className={aspectRatio === ratio ? "admin-ratio-button active" : "admin-ratio-button"} type="button" key={ratio} onClick={() => selectRatio(ratio)}>{ratio.replace(" / ", ":")}</button>)}
          </div>
          <div className={`watermark-preview-photo ${aspectRatio === "9 / 16" ? "watermark-preview-portrait" : ""}`} style={{ position: "relative", aspectRatio, overflow: "hidden", background: "linear-gradient(135deg, #687b86 0%, #d9b58e 48%, #38434b 100%)" }}>
            <div className="watermark-preview-placeholder">Placeholder preview</div>
            {selectedWatermarkUrl && <img className="watermark-preview-overlay" src={selectedWatermarkUrl} alt="Watermark overlay preview" style={{ position: "absolute", zIndex: 2, maxWidth: `${scale}%`, height: "auto", ...positionStyle(position) }} />}
          </div>
          <p>Placeholder preview only. Position and size update immediately without using a real gallery photo.</p>
        </div>
        <form onSubmit={submit} className="admin-settings-form mt-4">
          <label className="admin-settings-field">
            Upload or replace watermark{" "}
            <input
              className="admin-file-input"
              name="watermark"
              type="file"
              accept="image/png,image/webp"
              disabled={busy}
              onChange={handleWatermarkChange}
            />
          </label>
          <label className="admin-settings-field">
            Position
            <select className="admin-input" name="position" value={position} onChange={(event) => { setPosition(event.target.value); updatePreset("position", event.target.value); }}>
              {["top-left", "top-center", "top-right", "center-left", "center", "center-right", "bottom-left", "bottom-center", "bottom-right"].map((value) => <option key={value} value={value}>{value.replace("-", " ")}</option>)}
            </select>
          </label>
          <label className="admin-settings-field">
            Size <span>{scale}% of photo width</span>
            <input className="admin-range" type="range" name="scale" min="8" max="60" value={scale} onChange={(event) => { const value = Number(event.target.value); setScale(value); updatePreset("scale", value); }} />
          </label>
          <input type="hidden" name="presets" value={JSON.stringify(presets)} />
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
        </div>
      </section>
    </>
  );
}
