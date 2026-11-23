import { WeaverseClient } from "@weaverse/hydrogen/react-router";
import { createCustomerAccount } from "~/.server/customer-account";
import { AppSession } from "~/.server/session";
import {
  createRequestStorefront,
  resolveRequestLocale,
  type Storefront,
} from "~/.server/storefront";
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
 * There is no `context.cart`: the cart is served by Hydrogen's cart handlers
 * at `/api/cart`, registered in `server.ts`.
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
  // catalog for. This needs the Storefront client, so it runs after the
  // client exists.
  const localization = await loadStoreLocalization(storefront, request);

  const weaverse = new WeaverseClient({
    storefront,
    // The theme locale, with its `pathPrefix` and `label` for Studio.
    locale: resolveRequestLocale(request),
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
  };
}

export type AppContext = Awaited<ReturnType<typeof createAppContext>>;

export type { Storefront };
