"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { mergeGalleryMedia, upsertGalleryMediaItem } from "./media-state.mjs";

export default function GalleryMediaManager({ galleryId, media }) {
  const router = useRouter();
  const fileInputRef = useRef(null);

  const [mediaItems, setMediaItems] = useState(() => media);
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [retryUploads, setRetryUploads] = useState([]);
  const [isReprocessing, setIsReprocessing] = useState(false);
  const [reprocessCursor, setReprocessCursor] = useState(null);
  const [replacingId, setReplacingId] = useState(null);
  const [removedMediaIds, setRemovedMediaIds] = useState(() => new Set());
  const [previewVersions, setPreviewVersions] = useState({});
  const [failedPreviewIds, setFailedPreviewIds] = useState(() => new Set());
  const [pendingPreviewVersions, setPendingPreviewVersions] = useState({});
  const visibleMedia = mergeGalleryMedia(mediaItems, media).filter(
    (item) => !removedMediaIds.has(item.id),
  );

  function refreshPreview(mediaId) {
    setFailedPreviewIds((current) => {
      const next = new Set(current);
      next.delete(mediaId);
      return next;
    });
    setPendingPreviewVersions((current) => ({
      ...current,
      [mediaId]: crypto.randomUUID(),
    }));
  }

  function handlePreviewLoaded(mediaId, version) {
    setPreviewVersions((current) => ({ ...current, [mediaId]: version }));
    setPendingPreviewVersions((current) => {
      if (current[mediaId] !== version) return current;
      const next = { ...current };
      delete next[mediaId];
      return next;
    });
  }

  async function uploadOne(file, mediaId, replaceMediaId = null) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mediaId", mediaId);
      if (replaceMediaId) formData.append("replaceMediaId", replaceMediaId);
      const response = await fetch(`/api/admin/galleries/${galleryId}/media`, {
        method: "POST",
        body: formData,
      });
      const result = await response.json();
      if (response.ok) return result.media;
      if (response.status !== 503 || attempt === 2) {
        throw new Error(result.error || "Upload failed.");
      }
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }

  async function handleReplacement(event) {
    const file = event.target.files?.[0];
    const mediaId = replacingId;
    event.target.value = "";
    if (!file || !mediaId) return;
    setError("");
    setMessage("");
    setIsUploading(true);
    setReplacingId(mediaId);
    try {
      const uploadedMedia = await uploadOne(file, crypto.randomUUID(), mediaId);
      setMediaItems((current) =>
        upsertGalleryMediaItem(current, uploadedMedia),
      );
      refreshPreview(mediaId);
      setMessage("Photo replaced. A new media revision is now active.");
      router.refresh();
    } catch (replacementError) {
      setError(replacementError.message || "Photo replacement failed.");
    } finally {
      setIsUploading(false);
      setReplacingId(null);
    }
  }

  async function handleDelete(item) {
    if (!window.confirm("Delete this photo from the gallery?")) return;

    setDeletingId(item.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/admin/galleries/${galleryId}/media/${item.id}`,
        { method: "DELETE" },
      );
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 503 || response.status === 409)
          router.refresh();
        throw new Error(result.error || "Delete failed.");
      }
      setMediaItems((current) =>
        current.filter((candidate) => candidate.id !== item.id),
      );
      setRemovedMediaIds((current) => {
        const next = new Set(current);
        next.add(item.id);
        return next;
      });
      setMessage("Photo deleted from storage and gallery.");
      router.refresh();
    } catch (deleteError) {
      setError(deleteError.message || "Photo deletion failed. Please retry.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleSetCover(item) {
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/admin/galleries/${galleryId}/media/${item.id}`,
        { method: "PATCH" },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Banner update failed.");
      setMediaItems((current) =>
        current.map((candidate) => ({
          ...candidate,
          isCover: candidate.id === item.id,
        })),
      );
      setMessage("Gallery banner updated.");
      router.refresh();
    } catch (coverError) {
      setError(coverError.message || "Banner update failed.");
    }
  }

  async function handleUpload(event) {
    const files = Array.from(event.target.files || []);

    if (!files.length) return;

    setIsUploading(true);
    setError("");
    setMessage("");
    setProgress({ current: 0, total: files.length });

    let uploadedCount = 0;
    const failedFiles = [];
    const failedRetries = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const mediaId = crypto.randomUUID();

        setProgress({ current: i + 1, total: files.length });

        try {
          const uploadedMedia = await uploadOne(files[i], mediaId);
          setMediaItems((current) =>
            upsertGalleryMediaItem(current, uploadedMedia),
          );
          uploadedCount++;
        } catch (uploadError) {
          failedFiles.push(
            `${files[i].name}: ${uploadError.message || "upload failed"}`,
          );
          if (uploadError.message?.includes("pending")) {
            failedRetries.push({ file: files[i], mediaId });
          }
        }
      }

      setRetryUploads((previous) => [...previous, ...failedRetries]);

      if (uploadedCount > 0) {
        setMessage(`${uploadedCount} photo(s) uploaded successfully.`);
        router.refresh();
      }

      if (failedFiles.length > 0) {
        setError(`Failed to upload: ${failedFiles.join(", ")}`);
      }
    } finally {
      setIsUploading(false);
      setProgress({ current: 0, total: 0 });

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function handleRetryUploads() {
    if (!retryUploads.length) return;
    const pending = [...retryUploads];
    setRetryUploads([]);
    setIsUploading(true);
    setError("");
    setMessage("");
    setProgress({ current: 0, total: pending.length });
    const failed = [];
    let completed = 0;
    try {
      for (let index = 0; index < pending.length; index++) {
        setProgress({ current: index + 1, total: pending.length });
        try {
          const uploadedMedia = await uploadOne(
            pending[index].file,
            pending[index].mediaId,
          );
          setMediaItems((current) =>
            upsertGalleryMediaItem(current, uploadedMedia),
          );
          completed++;
        } catch (uploadError) {
          failed.push(pending[index]);
          setError(uploadError.message || "Upload remains pending.");
        }
      }
      setRetryUploads(failed);
      if (completed > 0) {
        setMessage(`${completed} photo(s) uploaded successfully.`);
        router.refresh();
      }
    } finally {
      setIsUploading(false);
      setProgress({ current: 0, total: 0 });
    }
  }

  async function reprocessPhotos() {
    setIsReprocessing(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/admin/galleries/${galleryId}/watermark/reprocess`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cursor: reprocessCursor }),
        },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Processing failed.");
      setReprocessCursor(result.nextCursor);
      setMessage(
        `Processed ${result.processed} photo(s).${result.nextCursor ? " More photos can be processed in another batch." : ""}`,
      );
      if (result.failures.length)
        setError(`${result.failures.length} photo(s) need another retry.`);
      router.refresh();
    } catch (failure) {
      setError(failure.message || "Processing failed.");
    } finally {
      setIsReprocessing(false);
    }
  }

  return (
    <section className="admin-card">
      <h2>Upload Photos</h2>

      <p>Select photos to upload. Maximum file size is 15 MB per photo.</p>

      <div className="mt-4">
        <input
          ref={fileInputRef}
          id="gallery-photo-upload"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
          multiple
          disabled={isUploading}
          onChange={handleUpload}
          className="sr-only"
        />

        <label
          htmlFor="gallery-photo-upload"
          className={`group flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 px-6 py-10 text-center transition hover:border-violet-500 hover:bg-violet-50 ${
            isUploading ? "pointer-events-none opacity-50" : ""
          }`}
        >
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-violet-100 text-violet-600 transition group-hover:scale-105">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="28"
              height="28"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <path d="m17 8-5-5-5 5" />
              <path d="M12 3v12" />
            </svg>
          </div>

          <span className="text-base font-semibold text-gray-900">
            {isUploading ? "Uploading photos..." : "Click to upload photos"}
          </span>

          <span className="mt-1 text-sm text-gray-500">
            Select multiple images at once
          </span>

          <span className="mt-3 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition group-hover:bg-violet-700">
            Browse Photos
          </span>

          <span className="mt-3 text-xs text-gray-400">
            JPG, PNG, WEBP, AVIF, GIF · Maximum 15 MB per photo
          </span>
        </label>
      </div>

      {isUploading && (
        <div className="mt-4 rounded-xl border border-violet-200 bg-violet-50 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-gray-900">
                Uploading photos
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Please wait while your photos are being uploaded.
              </p>
            </div>

            <span className="text-sm font-bold text-violet-700">
              {progress.total > 0
                ? Math.round((progress.current / progress.total) * 100)
                : 0}
              %
            </span>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-violet-200">
            <div
              className="h-full rounded-full bg-violet-600 transition-all duration-300"
              style={{
                width: `${
                  progress.total > 0
                    ? (progress.current / progress.total) * 100
                    : 0
                }%`,
              }}
            />
          </div>

          <div className="mt-2 flex items-center justify-between">
            <span className="text-xs text-gray-600">
              Photo {progress.current} of {progress.total}
            </span>

            <span className="text-xs font-medium text-violet-700">
              In progress
            </span>
          </div>
        </div>
      )}

      {message && <p role="status">{message}</p>}

      {error && <p role="alert">{error}</p>}

      {retryUploads.length > 0 && (
        <button
          className="admin-secondary-button"
          type="button"
          disabled={isUploading}
          onClick={handleRetryUploads}
        >
          Retry {retryUploads.length} pending upload(s)
        </button>
      )}

      {visibleMedia.length > 0 && (
        <div className="mt-6">
          <button
            className="admin-secondary-button"
            type="button"
            onClick={reprocessPhotos}
            disabled={isUploading || isReprocessing}
          >
            {isReprocessing
              ? "Processing photos..."
              : "Process photo previews (up to 10)"}
          </button>
          {/* Gallery Header */}
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-gray-900">
                Uploaded Photos
              </h3>
              <p className="mt-1 text-sm text-gray-500">
                Manage your gallery images.
              </p>
            </div>

            <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-semibold text-violet-700">
              {visibleMedia.length} Photos
            </span>
          </div>

          {/* Gallery Grid */}
          <ul
            className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4"
            aria-label="Gallery photos"
          >
            {visibleMedia.map((item) => {
              const isReady = item.storageStatus === "READY" && !item.trash;

              const cleanupFailed = item.trash?.status === "CLEANUP_FAILED";
              const previewUrl = `/api/admin/galleries/${galleryId}/media/${item.id}?variant=thumbnail`;
              const pendingPreviewVersion = pendingPreviewVersions[item.id];
              const previewVersion =
                pendingPreviewVersion || previewVersions[item.id];
              const refreshedPreviewUrl = previewVersion
                ? `${previewUrl}&v=${encodeURIComponent(previewVersion)}`
                : null;

              return (
                <li
                  key={item.id}
                  className="group overflow-hidden rounded-xl border border-gray-200 bg-white transition duration-200 hover:-translate-y-0.5 hover:border-violet-300 hover:shadow-md"
                >
                  {/* Image Preview */}
                  <div className="relative aspect-[4/3] overflow-hidden bg-gray-100">
                    {isReady ? (
                      <>
                        <Image
                          alt={item.altText || "Gallery photo"}
                          src={previewUrl}
                          fill
                          unoptimized
                          loading="lazy"
                          decoding="async"
                          onError={() =>
                            setFailedPreviewIds((current) => {
                              const next = new Set(current);
                              next.add(item.id);
                              return next;
                            })
                          }
                          className="object-cover transition duration-300 group-hover:scale-105"
                          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                        />
                        {failedPreviewIds.has(item.id) && (
                          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-gray-100 px-3 text-center text-xs font-medium text-gray-500">
                            Preview unavailable
                          </div>
                        )}
                        {refreshedPreviewUrl && (
                          <Image
                            alt=""
                            aria-hidden="true"
                            src={refreshedPreviewUrl}
                            fill
                            unoptimized
                            onLoad={() =>
                              handlePreviewLoaded(item.id, previewVersion)
                            }
                            className={`object-cover transition-opacity duration-300 group-hover:scale-105 ${pendingPreviewVersion ? "opacity-0" : "opacity-100"}`}
                            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                          />
                        )}
                      </>
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                        <span className="text-2xl">
                          {cleanupFailed
                            ? "⚠️"
                            : item.storageStatus === "PENDING"
                              ? "⏳"
                              : "🗑️"}
                        </span>

                        <span className="px-2 text-xs font-medium text-gray-500">
                          {cleanupFailed
                            ? "Cleanup failed"
                            : item.storageStatus === "PENDING"
                              ? "Upload pending"
                              : "Deleting photo"}
                        </span>
                      </div>
                    )}

                    {/* Photo Status */}
                    <div className="absolute left-2 top-2">
                      <span
                        className={`rounded-md px-2 py-1 text-[10px] font-semibold shadow-sm ${
                          isReady
                            ? item.isCover
                              ? "bg-violet-600 text-white"
                              : "bg-white/95 text-gray-700"
                            : cleanupFailed
                              ? "bg-red-100 text-red-700"
                              : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {isReady
                          ? item.isCover
                            ? "COVER PHOTO"
                            : "GALLERY PHOTO"
                          : cleanupFailed
                            ? "CLEANUP FAILED"
                            : item.storageStatus === "PENDING"
                              ? "PENDING"
                              : "DELETING"}
                      </span>
                    </div>
                  </div>

                  {/* Photo Details */}
                  <div className="p-3">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-medium text-gray-700">
                        {isReady
                          ? item.isCover
                            ? "Cover image"
                            : "Gallery image"
                          : cleanupFailed
                            ? "Retry cleanup with delete"
                            : "Not visible to guests"}
                      </span>

                      <span className="shrink-0 text-[11px] text-gray-400">
                        {item.sizeBytes
                          ? `${(item.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                          : ""}
                      </span>
                    </div>

                    {replacingId === item.id && (
                      <input
                        autoFocus
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                        onChange={handleReplacement}
                      />
                    )}

                    {/* Delete Button */}
                    {!item.isCover && isReady && (
                      <button
                        className="mb-2 flex w-full items-center justify-center rounded-lg border border-violet-200 px-3 py-2 text-xs font-semibold text-violet-700 transition hover:border-violet-300 hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-50"
                        type="button"
                        disabled={isUploading || deletingId !== null}
                        onClick={() => handleSetCover(item)}
                      >
                        Set as banner
                      </button>
                    )}
                    <button
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 transition hover:border-red-300 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                      type="button"
                      disabled={isUploading || deletingId !== null}
                      onClick={() => handleDelete(item)}
                    >
                      {deletingId === item.id ? (
                        <>
                          <span className="h-3 w-3 animate-spin rounded-full border-2 border-red-500 border-t-transparent" />
                          Deleting...
                        </>
                      ) : (
                        <>
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M3 6h18" />
                            <path d="M8 6V4h8v2" />
                            <path d="m19 6-1 14H6L5 6" />
                            <path d="M10 11v6" />
                            <path d="M14 11v6" />
                          </svg>
                          Delete photo
                        </>
                      )}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
