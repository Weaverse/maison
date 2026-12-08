/**
 * Local port of classic Hydrogen's `getPaginationVariables` (`@shopify/hydrogen@2026.4`, MIT).
 * Hydrogen 2026.10 no longer exports it. Reads the `after`/`before` cursor params
 * (or `${namespace}_after`/`${namespace}_before`) from the request URL: the cursor names
 * Hydrogen 2026.10's collection helpers clear when filters or sort change.
 *
 * Classic links (`?cursor=&direction=`) are still read when the URL has
 * neither: `server.ts` 301s a document request for one, but a client-side
 * navigation fetches the route's `.data` without a redirect, and must land on
 * the same page.
 */
export function getPaginationVariables(
  request: Request,
  options: { pageBy: number; namespace?: string } = { pageBy: 20 },
):
  | { last: number; startCursor: string | null }
  | { first: number; endCursor: string | null } {
  if (typeof request?.url === "undefined") {
    throw new Error(
      "getPaginationVariables must be called with the Request object passed to your loader function",
    );
  }

  const { pageBy, namespace = "" } = options;
  const searchParams = new URLSearchParams(new URL(request.url).search);
  const prefix = namespace ? `${namespace}_` : "";
  const before = searchParams.get(`${prefix}before`);
  const after = searchParams.get(`${prefix}after`);

  if (before) {
    return { last: pageBy, startCursor: before };
  }
  if (after) {
    return { first: pageBy, endCursor: after };
  }
  // Classic `<Pagination>`: `direction=previous` pages back, anything else
  // forward (see `legacyPaginationRedirect`).
  const legacyCursor = searchParams.get(`${prefix}cursor`);
  if (legacyCursor) {
    return searchParams.get(`${prefix}direction`) === "previous"
      ? { last: pageBy, startCursor: legacyCursor }
      : { first: pageBy, endCursor: legacyCursor };
  }
  return { first: pageBy, endCursor: null };
}

const LEGACY_CURSOR_PARAM = /^(?:(.+)_)?cursor$/;

/**
 * Where a classic Hydrogen pagination link points now, or `null` when the URL
 * has no classic cursor.
 *
 * Classic `<Pagination>` wrote `?cursor=<cursor>&direction=next|previous`
 * (namespaced as `${namespace}_cursor`); the port reads `?after=`/`?before=`.
 * Shared and indexed links to page 2 and beyond would otherwise open the first
 * page without saying so. `direction=previous` becomes `before`, anything else
 * `after`, as classic read it. Other params, and an `after`/`before` already
 * on the URL, are kept.
 */
export function legacyPaginationRedirect(url: URL): string | null {
  const params = new URLSearchParams(url.search);
  let changed = false;
  for (const key of [...params.keys()]) {
    const match = key.match(LEGACY_CURSOR_PARAM);
    if (!match) {
      continue;
    }
    const prefix = match[1] ? `${match[1]}_` : "";
    const cursor = params.get(key);
    const direction = params.get(`${prefix}direction`);
    params.delete(key);
    params.delete(`${prefix}direction`);
    changed = true;
    if (
      cursor &&
      !params.has(`${prefix}after`) &&
      !params.has(`${prefix}before`)
    ) {
      params.set(
        direction === "previous" ? `${prefix}before` : `${prefix}after`,
        cursor,
      );
    }
  }
  if (!changed) {
    return null;
  }
  const search = params.toString();
  return `${url.pathname}${search ? `?${search}` : ""}${url.hash}`;
}
