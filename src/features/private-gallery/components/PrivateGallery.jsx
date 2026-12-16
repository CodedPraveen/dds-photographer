import { FindMyPhotos } from "./FindMyPhotos";
import styles from "./PrivateGallery.module.css";
import { ProtectedMediaImage } from "./ProtectedMediaImage";

export function PrivateGallery({ gallery, token, faceSearchConsented }) {
  const faceOnly = ["FACE_SEARCH", "VIP_FACE_SEARCH"].includes(
    gallery.accessMode,
  );
  return (
    <main className={styles.galleryPage}>
      <header className={styles.galleryHeader}>
        <div>
          <p className={styles.eyebrow}>DDS Photographer · Private gallery</p>
          <h1 className={styles.galleryHeading}>{gallery.title}</h1>
        </div>
        <p className={styles.privateNote}>Private access</p>
      </header>

      <FindMyPhotos token={token} faceSearchConsented={faceSearchConsented} />

      {!faceOnly && gallery.media.length ? (
        <section
          aria-label="Private photographs"
          className={styles.galleryGrid}
        >
          {gallery.media.map((item, index) => (
            <figure className={styles.galleryItem} key={item.id}>
              <ProtectedMediaImage
                alt={item.altText}
                className={styles.galleryImage}
                fill
                loading={index < 3 ? "eager" : "lazy"}
                decoding="async"
                sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw"
                src={`/gallery/${encodeURIComponent(token)}/media/${encodeURIComponent(item.id)}?variant=thumbnail`}
                unoptimized
              />
            </figure>
          ))}
        </section>
      ) : faceOnly ? (
        <p className={styles.emptyGallery}>
          Complete Find My Photos to see your matching photographs.
        </p>
      ) : (
        <p className={styles.emptyGallery}>
          This gallery is ready, but its photographs have not been added yet.
        </p>
      )}
    </main>
  );
}
