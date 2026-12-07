/**
 * Cart endpoints shared by the server handlers (`app/.server/cart.ts`) and the
 * forms that post to them. All are unprefixed: Hydrogen's request handlers
 * match them with or without a locale prefix, and take the locale from the
 * page that called them.
 */

/** Hydrogen's cart handlers: read the cart, and every line/discount/note change. */
export const CART_API_PATH = "/api/cart";

/**
 * Sets the cart's country (the country selector) or B2B company location
 * (the location selector). Posts `countryCode` and/or `companyLocationId`,
 * plus `redirectTo` for a native form post.
 */
export const CART_BUYER_IDENTITY_PATH = "/api/cart/buyer-identity";

/**
 * Applies or removes gift card codes, which Hydrogen's cart handlers do not
 * cover. Posts `intent` (`add` with `giftCardCodes`, `remove` with
 * `appliedGiftCardIds`), plus `redirectTo` for a native form post.
 */
export const CART_GIFT_CARDS_PATH = "/api/cart/gift-cards";

/**
 * Search param on the cart page after a cart link whose change got no answer
 * from Shopify: the change may or may not have been made, so the page asks
 * the buyer to check the cart rather than open the link again.
 */
export const CART_LINK_UNCONFIRMED_PARAM = "link";
export const CART_LINK_UNCONFIRMED_VALUE = "unconfirmed";

/** Any origin will do: only whether a path leaves it matters. */
const REDIRECT_BASE = "https://redirect.invalid";
// oxlint-disable-next-line no-control-regex -- control characters are the point
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F]/;

/**
 * A same-origin path to send a native form post to, or `fallback`.
 *
 * Judged on the URL a browser (and Hydrogen's `new URL(location, origin)`)
 * would actually resolve, not on its first characters: the URL parser drops
 * tabs and line breaks and reads `\` as `/`, so `"/\t/evil.example"` passed
 * a check of the second character and resolved to `https://evil.example/`.
 * Control characters are refused outright, the value is resolved against a
 * placeholder origin, and only a result on that origin is kept, returned as
 * its normalized path, query and hash, and only when that path, parsed again,
 * stays on the origin too.
 */
export function safeRedirectPath(
  value: FormDataEntryValue | null | undefined,
  fallback: string,
): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    CONTROL_CHARACTERS.test(value)
  ) {
    return fallback;
  }
  let resolved: URL;
  try {
    resolved = new URL(value, REDIRECT_BASE);
  } catch {
    return fallback;
  }
  if (resolved.origin !== REDIRECT_BASE) {
    return fallback;
  }
  const path = `${resolved.pathname}${resolved.search}${resolved.hash}`;
  // What is returned is parsed again (by Hydrogen, against the request's
  // origin), so it is the value that has to stay on the store, not only the
  // input: dot segments normalize `/a/..//evil.example` to `//evil.example`,
  // which a second parse reads as another host.
  if (
    path.startsWith("//") ||
    new URL(path, REDIRECT_BASE).origin !== REDIRECT_BASE
  ) {
    return fallback;
  }
  return path;
}

type CartUserErrorLike = {
  code?: string | null;
  field?: readonly string[] | null;
};

/**
 * What a buyer-identity sync before a cart change came to.
 *
 * - `synced`: the cart is in the buyer's country and on the buyer.
 * - `missing-cart`: the cookie's cart no longer exists (expired, or checked
 *   out); the change goes on without it, so a new cart is created in the
 *   request's locale.
 * - `failed`: Shopify refused the move. The change must not go ahead: the
 *   cart would keep the previous country's prices and taxes, or lose the B2B
 *   company location its prices depend on.
 */
export function buyerSyncOutcome(
  userErrors: readonly CartUserErrorLike[],
): "synced" | "missing-cart" | "failed" {
  if (userErrors.length === 0) {
    return "synced";
  }
  const missingCart = userErrors.every(
    (error) =>
      error.code === "INVALID" && Boolean(error.field?.includes("cartId")),
  );
  return missingCart ? "missing-cart" : "failed";
}

/**
 * Marks the response as holding this buyer's cart when it does.
 *
 * The root loader puts the cart in the page's HTML (it seeds the cart store,
 * so nothing flickers in after hydration). Such a page must never be stored
 * by a shared cache, so a response whose data carries a cart is marked
 * personalized, which `requestContext.applyResponseHeaders()` in `server.ts`
 * turns into `private, no-store`. Pages for shoppers with no cart are left
 * cacheable. Returns `data` unchanged.
 */
export function personalizeCartResponse<T extends { cart?: unknown }>(
  requestContext: { markResponseAsPersonalized(reason: string): void },
  data: T,
): T {
  if (data.cart) {
    requestContext.markResponseAsPersonalized("cart");
  }
  return data;
}
