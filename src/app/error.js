"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function GlobalError({ error, reset }) {
  useEffect(() => {
    console.error("Unhandled application error.", error);
  }, [error]);

  return (
    <main className="error-page" role="alert">
      <div className="error-card">
        <p className="error-eyebrow">Something went wrong</p>
        <h1>We could not complete that request.</h1>
        <p>
          Please try again. If the problem continues, check your internet
          connection or return to the home page.
        </p>
        <div className="error-actions">
          <button className="error-button" onClick={reset} type="button">
            Try again
          </button>
          <Link className="error-link" href="/">
            Return home
          </Link>
        </div>
      </div>
    </main>
  );
}
