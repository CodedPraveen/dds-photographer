"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

export default function GalleryMediaManager({ galleryId, media }) {
  const router = useRouter();
  const fileInputRef = useRef(null);

  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [retryUploads, setRetryUploads] = useState([]);

  async function uploadOne(file, mediaId) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mediaId", mediaId);
      const response = await fetch(`/api/admin/galleries/${galleryId}/media`, {
        method: "POST",
        body: formData,
      });
      const result = await response.json();
      if (response.ok) return;
      if (response.status !== 503 || attempt === 2) {
        throw new Error(result.error || "Upload failed.");
      }
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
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
      setMessage("Photo deleted from storage and gallery.");
      router.refresh();
    } catch (deleteError) {
      setError(deleteError.message || "Photo deletion failed. Please retry.");
    } finally {
      setDeletingId(null);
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
          await uploadOne(files[i], mediaId);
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
          await uploadOne(pending[index].file, pending[index].mediaId);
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

  return (
    <section className="admin-card">
      <h2>Gallery Photos</h2>

      <p>Select photos to upload. Maximum file size is 15 MB per photo.</p>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
        multiple
        disabled={isUploading}
        onChange={handleUpload}
      />

      {isUploading && (
        <p>
          Uploading {progress.current} of {progress.total} photos...
        </p>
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

      {media.length > 0 && (
        <ul className="gallery-media-admin-list" aria-label="Gallery photos">
          {media.map((item) => (
            <li className="gallery-media-admin-item" key={item.id}>
              {item.storageStatus === "READY" && !item.trash ? (
                <Image
                  alt={item.altText}
                  height={360}
                  src={`/api/admin/galleries/${galleryId}/media/${item.id}`}
                  unoptimized
                  width={480}
                />
              ) : (
                <span role="status">
                  {item.trash?.status === "CLEANUP_FAILED"
                    ? "Deletion cleanup pending"
                    : item.storageStatus === "PENDING"
                      ? "Upload pending"
                      : "Deleting"}
                </span>
              )}
              <span>
                {item.storageStatus === "READY" && !item.trash
                  ? item.isCover
                    ? "Cover photo"
                    : "Gallery photo"
                  : item.trash?.status === "CLEANUP_FAILED"
                    ? "Retry cleanup with Delete photo"
                    : "Not visible to guests"}
                {item.sizeBytes
                  ? ` · ${(item.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                  : ""}
              </span>
              <button
                className="admin-danger-button"
                type="button"
                disabled={isUploading || deletingId !== null}
                onClick={() => handleDelete(item)}
              >
                {deletingId === item.id ? "Deleting…" : "Delete photo"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
