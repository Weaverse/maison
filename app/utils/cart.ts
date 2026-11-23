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
 * A same-origin path to send a native form post to, or `fallback`. Rejects
 * absolute and protocol-relative URLs (browsers read `/\` as `//` too), so
 * `redirectTo` cannot point anywhere else.
 */
export function safeRedirectPath(
  value: FormDataEntryValue | null | undefined,
  fallback: string,
): string {
  if (typeof value !== "string" || !value.startsWith("/")) {
    return fallback;
  }
  const second = value.charAt(1);
  return second === "/" || second === "\\" ? fallback : value;
}
