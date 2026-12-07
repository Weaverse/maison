import { WeaverseClient } from "@weaverse/hydrogen/react-router";
import { createServerCart } from "~/.server/cart";
import { resolveCartOwnership } from "~/.server/cart-ownership";
import { createCustomerAccount } from "~/.server/customer-account";
import { AppSession } from "~/.server/session";
import {
  createRequestStorefront,
  resolveRequestLocale,
  type Storefront,
} from "~/.server/storefront";
import { CONTENT_LOCALES } from "~/utils/const";
import { loadStoreLocalization } from "~/utils/localization.server";
import { components } from "~/weaverse/components";
import { getThemeSchema } from "~/weaverse/schema.server";

/**
 * The per-request values every loader and action reads from `context`.
 *
 * Hydrogen 2026.10 has no `createHydrogenContext()`; the theme builds the
 * same shape itself and `server.ts` copies it onto React Router's context, so
 * loaders keep reading `context.storefront`, `context.weaverse` and friends
 * (typed in `env.d.ts`).
 *
 * The shopper's cart is served by Hydrogen's cart handlers, registered in
 * `server.ts`, and read in the browser through the cart store.
 * `context.cart` is only for the server-side flows that change it outside
 * the store (`createServerCart`). `cartOwnership` is the theme's verdict on
 * the request's cart (see `resolveCartOwnership`); `server.ts` enforces it
 * before any handler or route runs, and `context.cart` only ever holds the
 * cart it allowed.
 */
export async function createAppContext(
  request: Request,
  env: Env,
  executionContext: ExecutionContext,
) {
  if (!env?.SESSION_SECRET) {
    throw new Error("SESSION_SECRET environment variable is not set");
  }

  const waitUntil = executionContext.waitUntil.bind(executionContext);
  const [cache, session] = await Promise.all([
    caches.open("hydrogen"),
    AppSession.init(request, [env.SESSION_SECRET]),
  ]);
  const storefront = createRequestStorefront({
    request,
    env,
    cache,
    waitUntil,
  });
  const customerAccount = createCustomerAccount({
    env,
    request,
    session,
    storefront,
  });

  // Shopify Markets decides what is live; the theme decides what it has a
  // catalog for. Both need the Storefront client, so they run after it
  // exists.
  const [localization, cartOwnership] = await Promise.all([
    loadStoreLocalization(storefront, request),
    resolveCartOwnership({ request, session, storefront, customerAccount }),
  ]);

  const weaverse = new WeaverseClient({
    storefront,
    // The theme locale, with its `pathPrefix` and `label` for Studio. Its
    // content is the language's (`weaverseContentLocale`); the Storefront
    // client above keeps the request's market for prices.
    locale: weaverseContentLocale(resolveRequestLocale(request)),
    env,
    cache,
    waitUntil,
    request,
    customerAccount,
    themeSchema: getThemeSchema(localization),
    components,
  });

  return {
    env,
    cache,
    waitUntil,
    session,
    storefront,
    customerAccount,
    localization,
    weaverse,
    cartOwnership,
    /**
     * The allowed cart, for server-side flows that change it outside the
     * cart store (B2Bridge, add-by-URL). See `createServerCart`.
     */
    cart: createServerCart({
      request,
      storefront,
      cartId: cartOwnership.cartId,
      identityUnavailable: cartOwnership.identityUnavailable,
    }),
  };
}

export type AppContext = Awaited<ReturnType<typeof createAppContext>>;

export type { Storefront };

/**
 * The locale Weaverse reads content for: the request's, or, for a language
 * shown in another market (vi-CA), the locale that holds that language's
 * content (vi-VN), keeping the request's path prefix for links.
 */
export function weaverseContentLocale<
  T extends { language: string; country: string; pathPrefix: string },
>(locale: T): T {
  if (
    CONTENT_LOCALES.some(
      (content) =>
        content.language === locale.language &&
        content.country === locale.country,
    )
  ) {
    return locale;
  }
  const content = CONTENT_LOCALES.find(
    (candidate) => candidate.language === locale.language,
  );
  return content
    ? { ...locale, ...content, pathPrefix: locale.pathPrefix }
    : locale;
}
