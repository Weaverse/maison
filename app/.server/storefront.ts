import {
  type CacheInstance,
  type CachingStrategy,
  createShopifyRequestContext,
  createStorefrontClient,
  type PublicStorefrontClient,
  type RequestScopedPrivateStorefrontClient,
  type ShopifyMatchedLocale,
  type ShopifyRequestContext,
} from "@shopify/hydrogen";
import type { I18nLocale } from "~/types/locale";
import { getRequestI18n } from "~/utils/localization.server";
import { i18n } from "~/utils/locale";

// The bare client types default their per-call options to `{}`, which drops
// `cache` from `graphql()`. Every query passes one, so carry it here.
type StorefrontCallOptions = { cache?: CachingStrategy };

/**
 * The locale the client resolved, with the theme's own fields (`currency`,
 * `label`, ...) that the i18n definition carries on every entry.
 */
export type StorefrontLocale = ShopifyMatchedLocale<typeof i18n>;

// The client types do not carry the i18n definition through, so its locale is
// typed as a bare `{language, country, pathPrefix}`; restore the theme's.
export type Storefront = (
  | RequestScopedPrivateStorefrontClient<StorefrontCallOptions>
  | PublicStorefrontClient<StorefrontCallOptions>
) & { locale: StorefrontLocale };

export type StorefrontRequestContext = ShopifyRequestContext<typeof i18n>;

/**
 * Paths Hydrogen's request handlers own that are reached without a locale
 * prefix: `/api/cart`, `/api/predictive-search`, the Storefront API proxy and
 * the Customer Account login, refresh and logout.
 */
const UNPREFIXED_HANDLER_PATH = /^\/(api\/|account\/(login|logout|refresh)$)/;

/**
 * The theme locale a request is served in.
 *
 * Pages carry the locale in their path. Hydrogen-owned endpoints are usually
 * called unprefixed, so for those the locale comes from the page that called
 * them: the login link's `return_to`, else the same-origin `Referer`. A
 * missing or foreign `Referer` falls back to the default locale.
 *
 * This only trusts `SUPPORTED_LOCALES`; `loadStoreLocalization` narrows it to
 * what Shopify Markets has live.
 */
export function resolveRequestLocale(request: Request): I18nLocale {
  const url = new URL(request.url);
  if (!UNPREFIXED_HANDLER_PATH.test(url.pathname)) {
    return getRequestI18n(request);
  }
  const fromPath = (pathname: string) =>
    getRequestI18n(new Request(new URL(pathname, url)));

  if (url.pathname === "/account/login") {
    const returnTo = url.searchParams.get("return_to");
    if (returnTo?.startsWith("/") && !returnTo.startsWith("//")) {
      return fromPath(returnTo);
    }
  }
  const referer = request.headers.get("Referer");
  if (!referer) {
    return fromPath("/");
  }
  try {
    const source = new URL(referer);
    return fromPath(source.origin === url.origin ? source.pathname : "/");
  } catch {
    return fromPath("/");
  }
}

// Oxygen sets `oxygen-buyer-ip`; the others cover local dev behind a proxy.
const BUYER_IP_HEADERS = [
  "oxygen-buyer-ip",
  "cf-connecting-ip",
  "x-forwarded-for",
] as const;
const DEVELOPMENT_BUYER_IP = "127.0.0.1";

function getBuyerIp(headers: Headers): string | undefined {
  for (const header of BUYER_IP_HEADERS) {
    const ip = headers.get(header)?.split(",")[0]?.trim();
    if (ip) {
      return ip;
    }
  }
  return process.env.NODE_ENV === "production"
    ? undefined
    : DEVELOPMENT_BUYER_IP;
}

/**
 * The request-scoped Storefront API client.
 *
 * Oxygen injects `PRIVATE_STOREFRONT_API_TOKEN` for a linked storefront; the
 * private client then forwards the buyer's IP for Shopify's bot protection.
 * Without a private token, or without a trusted buyer IP, the public token is
 * used, so running the theme locally with only the public token still works.
 */
export function createRequestStorefront({
  request,
  env,
  cache,
  waitUntil,
}: {
  request: Request;
  env: Env;
  cache: CacheInstance;
  waitUntil: ExecutionContext["waitUntil"];
}): Storefront {
  // Passed explicitly because Maison resolves the locale from more than the
  // URL path (see `resolveRequestLocale`).
  const { pathPrefix: _pathPrefix, ...locale } = resolveRequestLocale(request);
  const buyerIp = getBuyerIp(request.headers);
  const config = {
    storeDomain: env.PUBLIC_STORE_DOMAIN,
    storefrontId: env.PUBLIC_STOREFRONT_ID || undefined,
    cache,
    waitUntil,
  };

  if (env.PRIVATE_STOREFRONT_API_TOKEN && buyerIp) {
    return createStorefrontClient({
      type: "private",
      requestContext: createShopifyRequestContext({
        request,
        i18n,
        locale,
        buyerIp,
      }),
      config: {
        ...config,
        privateStorefrontToken: env.PRIVATE_STOREFRONT_API_TOKEN,
      },
    }) as Storefront;
  }

  return createStorefrontClient({
    type: "public",
    requestContext: createShopifyRequestContext({ request, i18n, locale }),
    config: {
      ...config,
      publicStorefrontToken: env.PUBLIC_STOREFRONT_API_TOKEN || undefined,
    },
  }) as Storefront;
}
