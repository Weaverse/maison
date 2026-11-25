import { createCartCookie } from "@shopify/hydrogen";
import type { LoaderFunctionArgs } from "react-router";
import { createBuyerCart, postThemeCart } from "~/.server/cart";
import { safeRedirectPath } from "~/utils/cart";

/**
 * Automatically applies a discount found on the url
 * If a cart exists it's updated with the discount, otherwise a cart is created with the discount already applied
 * @param ?redirect an optional path to return to otherwise return to the home page
 * @example
 * Example path applying a discount and redirecting
 * ```ts
 * /discount/FREESHIPPING?redirect=/products
 *
 * ```
 * @preserve
 */
export async function loader({ request, context, params }: LoaderFunctionArgs) {
  const { storefront, customerAccount, cart } = context;
  const { code } = params;

  const url = new URL(request.url);
  const searchParams = new URLSearchParams(url.search);
  // Same-origin paths only: `//host` and `/\host` lead off the site.
  const redirectParam = safeRedirectPath(
    searchParams.get("redirect") || searchParams.get("return_to"),
    "/",
  );
  searchParams.delete("redirect");
  searchParams.delete("return_to");
  const query = searchParams.toString();
  const headers = new Headers({
    Location: query
      ? `${redirectParam}${redirectParam.includes("?") ? "&" : "?"}${query}`
      : redirectParam,
  });

  if (code) {
    if (cart.getCartId()) {
      // Through the cart endpoint, so the cart moves to the buyer first and a
      // refused move leaves it as it was. The code replaces the cart's codes,
      // as before.
      const { result, headers: cartHeaders } = await postThemeCart(
        { request, storefront, customerAccount },
        { discountCodes: [code] },
      );
      if (result.type === "error") {
        console.warn("[cart] discount by URL refused:", result.error);
      }
      for (const cookie of cartHeaders.getSetCookie()) {
        headers.append("Set-Cookie", cookie);
      }
    } else {
      // No cart yet: one is created with the code, and with a signed-in
      // buyer on it from the start.
      const created = await createBuyerCart(
        storefront,
        (await customerAccount.getBuyer().catch(() => undefined)) ?? {},
        { discountCodes: [code] },
      );
      if (created.outcome === "created") {
        headers.append("Set-Cookie", createCartCookie(created.cartId));
      } else {
        console.warn("[cart] discount by URL refused:", created.result);
      }
    }
  }

  return new Response(null, { status: 303, headers });
}
