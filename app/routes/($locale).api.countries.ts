import type { LoaderFunctionArgs } from "react-router";
import { data } from "react-router";
import { CACHE_LONG, cacheControlHeader } from "~/utils/cache";

/**
 * The locales this storefront can serve — the theme's supported list narrowed
 * to what Shopify Markets has live, resolved once per request in the context.
 */
export async function loader({ context }: LoaderFunctionArgs) {
  const { availableLocales, defaultLocale, selectedLocale } =
    context.localization;

  return data(
    { availableLocales, defaultLocale, selectedLocale },
    { headers: { "cache-control": cacheControlHeader(CACHE_LONG) } },
  );
}
