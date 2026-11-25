import type { LoaderFunctionArgs } from "react-router";
import { checkoutFromPermalink } from "~/.server/cart";
import { b2bridgeOwnsCheckout } from "~/utils/b2bridge/checkout-routing";
import { prefixPathWithLocale } from "~/utils/locale";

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
 * before this route, except for a buyer B2Bridge charges; see `server.ts`.
 * That buyer is left at the cart, never sent to Shopify's checkout.
 * @preserve
 */
export async function loader({ request, context, params }: LoaderFunctionArgs) {
  const { storefront, customerAccount, env, cartOwnership } = context;
  const lines = (params.lines ?? "").split(",").map((line) => {
    const [variantId, quantity] = line.split(":");
    return {
      merchandiseId: `gid://shopify/ProductVariant/${variantId}`,
      quantity: Number.parseInt(quantity, 10),
    };
  });
  // Always a new cart, with the code and a signed-in buyer on it, straight
  // to checkout; refused or unanswered, never to checkout (see
  // `checkoutFromPermalink`). A buyer B2Bridge charges stops at the cart.
  const b2bridgeCheckout = b2bridgeOwnsCheckout(
    env,
    cartOwnership.customerSubject,
  );
  return checkoutFromPermalink(
    { request, storefront, customerAccount },
    {
      lines,
      discount: new URL(request.url).searchParams.get("discount"),
      cartPath: b2bridgeCheckout
        ? prefixPathWithLocale("/cart", storefront.locale)
        : undefined,
    },
  );
}

export default function Component() {
  return null;
}
