import { Cache, type CachingStrategy } from "@shopify/hydrogen";

/**
 * Classic Hydrogen's implicit Storefront API cache (`CacheDefault`): fresh for
 * a second, then served stale for a day while it refreshes. Hydrogen 2026.10
 * has no default, so every query passes a strategy explicitly; this one keeps
 * the behavior queries had before the upgrade.
 */
export const CACHE_DEFAULT = Cache({
  mode: "public",
  maxAge: 1,
  staleWhileRevalidate: 86_399,
});
export const CACHE_SHORT = Cache.short();
export const CACHE_LONG = Cache.long();
export const CACHE_NONE = Cache.none();

const CACHE_CONTROL_DIRECTIVES = {
  maxAge: "max-age",
  staleWhileRevalidate: "stale-while-revalidate",
  sMaxAge: "s-maxage",
  staleIfError: "stale-if-error",
} as const;

/**
 * A `Cache-Control` value for a caching strategy, as classic Hydrogen's
 * `generateCacheControlHeader` built it: `public, max-age=1,
 * stale-while-revalidate=9`.
 */
export function cacheControlHeader(strategy: CachingStrategy): string {
  const directives: string[] = [];
  for (const [key, value] of Object.entries(strategy)) {
    if (key === "mode") {
      directives.push(String(value));
    } else if (key in CACHE_CONTROL_DIRECTIVES && value !== undefined) {
      directives.push(
        `${CACHE_CONTROL_DIRECTIVES[key as keyof typeof CACHE_CONTROL_DIRECTIVES]}=${value}`,
      );
    }
  }
  return directives.join(", ");
}

export function routeHeaders({ loaderHeaders }: { loaderHeaders: Headers }) {
  // Keep the same cache-control headers when loading the page directly
  // versus when transitioning to the page from other areas in the app
  return {
    "Cache-Control": loaderHeaders.get("Cache-Control"),
  };
}
