import { FindMyPhotos } from "./FindMyPhotos";
import styles from "./PrivateGallery.module.css";
import { ProtectedMediaImage } from "./ProtectedMediaImage";

function GalleryTitle({ title }) {
  const words = title.split(" ");
  const last = words.pop();
  return <>{words.join(" ")} {last?.toLowerCase() === "gallery" ? <span>{last}</span> : last}</>;
}

export function PrivateGallery({ gallery, token, faceSearchConsented }) {
  const faceOnly = ["FACE_SEARCH", "VIP_FACE_SEARCH"].includes(
    gallery.accessMode,
  );
  return (
    <main className={styles.galleryPage}>
      <header className={styles.galleryHeader}>
        <div className={styles.galleryTitleBlock}>
          <p className={styles.eyebrow}>DDS Photographer · Private gallery</p>
          <h1 className={styles.galleryHeading}><GalleryTitle title={gallery.title} /></h1>
        </div>
        <p className={styles.privateNote}>◉&nbsp; Private access</p>
      </header>

      <FindMyPhotos token={token} faceSearchConsented={faceSearchConsented} />

      {!faceOnly && gallery.media.length ? (
        <section className={styles.photoSection} aria-labelledby="gallery-photos-title">
          <div className={styles.photoSectionHeader}>
            <div><h2 id="gallery-photos-title">Gallery Photos</h2><p>Your photographs from this gallery.</p></div>
            <span>{gallery.media.length} {gallery.media.length === 1 ? "Photo" : "Photos"}</span>
          </div>
          <div className={styles.galleryGrid}>
            {gallery.media.map((item, index) => (
              <figure className={styles.galleryItem} key={item.id}>
                <ProtectedMediaImage
                  alt={item.altText}
                  className={styles.galleryImage}
                  natural
                  loading={index < 3 ? "eager" : "lazy"}
                  decoding="async"
                  sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw"
                  src={`/gallery/${encodeURIComponent(token)}/media/${encodeURIComponent(item.id)}?variant=thumbnail`}
                  unoptimized
                />
              </figure>
            ))}
          </div>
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
