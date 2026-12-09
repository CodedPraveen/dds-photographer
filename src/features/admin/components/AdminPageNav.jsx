import Link from "next/link";

export function AdminPageNav({ page, hasNext, query }) {
  const href = (nextPage) => `?${new URLSearchParams({ ...query, page: String(nextPage) })}`;

  return (
    <nav className="admin-page-nav" aria-label="Results pages">
      {page > 1 && <Link href={href(page - 1)}>Previous</Link>}
      <span>Page {page}</span>
      {hasNext && <Link href={href(page + 1)}>Next</Link>}
    </nav>
  );
}
