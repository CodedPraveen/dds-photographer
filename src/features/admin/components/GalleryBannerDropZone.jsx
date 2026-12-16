"use client";

import Image from "next/image";
import { useState } from "react";

export default function GalleryBannerDropZone({ galleryId, banner }) {
  const [selected, setSelected] = useState(banner);
  const [isOver, setIsOver] = useState(false);

  function handleDrop(event) {
    event.preventDefault();
    setIsOver(false);
    const mediaId = event.dataTransfer.getData("application/x-gallery-media");
    const altText =
      event.dataTransfer.getData("application/x-gallery-alt") ||
      "Gallery banner";
    if (!mediaId) return;
    setSelected({ id: mediaId, altText });
  }

  return (
    <div
      className={`rounded-xl border-2 border-dashed p-3 transition ${
        isOver ? "border-violet-600 bg-violet-50" : "border-gray-300"
      }`}
      onDragEnter={(event) => {
        event.preventDefault();
        setIsOver(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={() => setIsOver(false)}
      onDrop={handleDrop}
    >
      <input type="hidden" name="bannerMediaId" value={selected?.id || ""} />
      {selected ? (
        <Image
          alt={selected.altText || "Gallery banner"}
          className="aspect-[4/3] w-full rounded-lg object-cover"
          src={`/api/admin/galleries/${galleryId}/media/${selected.id}?variant=thumbnail`}
          width={640}
          height={480}
          unoptimized
        />
      ) : (
        <div className="flex aspect-[4/3] items-center justify-center rounded-lg bg-gray-50 text-center text-sm text-gray-500">
          Drag an uploaded photo here
        </div>
      )}
      <p className="mt-3 text-center text-sm font-semibold text-gray-700">
        {isOver
          ? "Drop to set banner"
          : "Drag an uploaded photo here to set the banner"}
      </p>
    </div>
  );
}
