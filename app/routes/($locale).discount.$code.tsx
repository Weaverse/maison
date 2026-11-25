import type { LoaderFunctionArgs } from "react-router";
import { applyDiscountFromUrl } from "~/.server/cart";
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
  const location = query
    ? `${redirectParam}${redirectParam.includes("?") ? "&" : "?"}${query}`
    : redirectParam;

  if (!code) {
    return new Response(null, { status: 303, headers: { Location: location } });
  }
  // Applied to the cart, or a cart created with it; refused or unanswered,
  // answered as such (see `applyDiscountFromUrl`).
  return applyDiscountFromUrl(
    { request, storefront, customerAccount, cart },
    { code, location },
  );
}
