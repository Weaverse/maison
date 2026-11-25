import type { LoaderFunctionArgs } from "react-router";
import { postThemeCart } from "~/.server/cart";
import { requestWithCartId } from "~/utils/cart-ownership";

/**
 * Automatically creates a new cart based on the URL and redirects straight to checkout.
 * Expected URL structure:
 * ```ts
 * /cart/<variant_id>:<quantity>
 *
 * ```
 * More than one `<variant_id>:<quantity>` separated by a comma, can be supplied in the URL, for
 * carts with more than one product variant.
 *
 * @param `?discount` an optional discount code to apply to the cart
 * @example
 * Example path creating a cart with two product variants, different quantities, and a discount code:
 * ```ts
 * /cart/41007289663544:1,41007289696312:2?discount=HYDROBOARD
 *
 * ```
 *
 * Permalinks with `?payment` (the Shop Pay button's) are answered by Hydrogen
 * before this route; see `server.ts`.
 * @preserve
 */
export async function loader({ request, context, params }: LoaderFunctionArgs) {
  const { storefront, customerAccount } = context;
  const lines = (params.lines ?? "").split(",").map((line) => {
    const [variantId, quantity] = line.split(":");
    return {
      merchandiseId: `gid://shopify/ProductVariant/${variantId}`,
      quantity: Number.parseInt(quantity, 10),
    };
  });
  const discount = new URL(request.url).searchParams.get("discount");

  // Always a new cart, as before: the request goes in without a cart, so the
  // cart endpoint creates one, with a signed-in buyer on it from the start.
  const created = await postThemeCart(
    {
      request: requestWithCartId(request, undefined),
      storefront,
      customerAccount,
    },
    { lines },
  );
  if (!created.cart?.id || created.userErrors.length) {
    throw new Response("Link may be expired. Try checking the URL.", {
      status: 410,
    });
  }

  const headers = created.headers;
  let checkoutUrl = created.cart.checkoutUrl;
  if (discount) {
    const discounted = await postThemeCart(
      {
        request: requestWithCartId(request, created.cart.id),
        storefront,
        customerAccount,
      },
      { discountCodes: [discount] },
    );
    for (const cookie of discounted.headers.getSetCookie()) {
      headers.append("Set-Cookie", cookie);
    }
    checkoutUrl = discounted.cart?.checkoutUrl ?? checkoutUrl;
  }

  if (!checkoutUrl) {
    throw new Error("No checkout URL found");
  }
  headers.set("Location", checkoutUrl);
  return new Response(null, { status: 302, headers });
}

export default function Component() {
  return null;
}
