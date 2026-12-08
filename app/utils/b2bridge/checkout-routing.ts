import type { CartCustomerSubject } from "~/utils/cart-ownership";
import { isHeadlessConfigured } from "~/utils/b2bridge/headless.server";

/**
 * Who takes a buyer's money.
 *
 * With B2Bridge's headless API configured, a signed-in buyer's prices, cart
 * rules and order all come from B2Bridge: the cart prices through
 * `/api/b2b-cart-pricing` and pays through `/api/b2b-checkout`, which raises a
 * B2Bridge draft order. Shopify's own checkout would charge the price Shopify
 * computed instead, so no path may send that buyer there.
 *
 * `customerSubject` is the cart ownership gate's answer for this request:
 * a string for a signed-in customer, `null` for a guest, `undefined` when the
 * identity could not be established. Unknown is treated as signed in, the way
 * `resolveBuyerId` fails closed: a wholesale buyer the storefront merely
 * failed to identify must not end up at retail checkout.
 */
export function b2bridgeOwnsCheckout(
  env: Pick<Env, "HEADLESS_B2B_TOKEN" | "PUBLIC_STORE_DOMAIN">,
  customerSubject: CartCustomerSubject,
): boolean {
  return isHeadlessConfigured(env as Env) && customerSubject !== null;
}

/**
 * The storefront paths that lead into Shopify's checkout, as Hydrogen 2026.10
 * answers them (`handleShopifyRoutes`), or `null`:
 *
 * - `checkout`: `/checkout`, redirected to the current cart's `checkoutUrl`.
 * - `cart-permalink`: `/cart/<variant>:<qty>[,...]`, a new cart at checkout
 *   (Hydrogen's with `?payment`, the Shop Pay button's; the theme's without).
 * - `buy`: `/buy/<item>:<qty>[,...]`, handed to the Online Store.
 *
 * `pathname` is without the locale prefix. Patterns as Hydrogen's own
 * (`@shopify/hydrogen` `core/url`).
 */
export function shopifyCheckoutPath(
  pathname: string,
): "checkout" | "cart-permalink" | "buy" | null {
  if (/^\/checkout\/?$/.test(pathname)) {
    return "checkout";
  }
  if (/^\/cart\/\d+:\d+(?:,\d+:\d+)*$/.test(pathname)) {
    return "cart-permalink";
  }
  if (
    /^\/buy\/(?:[A-Za-z0-9._-]+|~[A-Za-z0-9_-]+):[1-9]\d*(?:,(?:[A-Za-z0-9._-]+|~[A-Za-z0-9_-]+):[1-9]\d*)*$/.test(
      pathname,
    )
  ) {
    return "buy";
  }
  return null;
}

/**
 * Where `server.ts` sends a request on a path into Shopify's checkout.
 *
 * - `cart`: answer with the cart page. A buyer B2Bridge charges pays from
 *   there; Hydrogen's `/checkout` and `/buy/...` would charge Shopify's price.
 * - `theme-permalink`: the theme's `/cart/<lines>` route, which builds the
 *   cart with the buyer on it, and leaves a B2Bridge buyer at the cart. A
 *   guest's Shop Pay link (`?payment`) is the one permalink it does not take.
 * - `shopify`: Hydrogen's handlers, as for any other request.
 */
export function checkoutRouting({
  pathname,
  searchParams,
  b2bridgeCheckout,
}: {
  /** Without the locale prefix. */
  pathname: string;
  searchParams: URLSearchParams;
  b2bridgeCheckout: boolean;
}): "cart" | "theme-permalink" | "shopify" {
  const path = shopifyCheckoutPath(pathname);
  if (b2bridgeCheckout && (path === "checkout" || path === "buy")) {
    return "cart";
  }
  if (
    path === "cart-permalink" &&
    (b2bridgeCheckout || !searchParams.has("payment"))
  ) {
    return "theme-permalink";
  }
  return "shopify";
}
