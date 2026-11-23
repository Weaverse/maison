/**
 * Keeps a response that sets cookies out of every shared cache.
 *
 * Decided on the final headers, not on what changed: a response is cacheable
 * or it is not, and any `Set-Cookie` on it — the session, a cart cookie,
 * Hydrogen's own — makes it personal. Leaves a response without cookies as
 * it is. Returns whether the response was made private.
 */
export function keepCookieResponsesPrivate(headers: Headers): boolean {
  if (headers.getSetCookie().length === 0) {
    return false;
  }
  headers.set("Cache-Control", "private, no-store");
  headers.delete("Surrogate-Control");
  // Vendor variants such as `Oxygen-Cache-Control` and `CDN-Cache-Control`.
  for (const name of [...headers.keys()]) {
    if (name.endsWith("-cache-control")) {
      headers.delete(name);
    }
  }
  return true;
}
