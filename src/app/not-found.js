import Link from "next/link";

export default function NotFound() {
  return (
    <main className="error-page" role="status">
      <div className="error-card">
        <p className="error-eyebrow">404 · Page not found</p>
        <h1>That page is not available.</h1>
        <p>
          The link may be outdated or the page may have moved. Return home and
          continue exploring the collection.
        </p>
        <Link className="error-link" href="/">
          Return home
        </Link>
      </div>
    </main>
  );
}
