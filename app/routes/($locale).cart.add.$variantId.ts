import type { LoaderFunctionArgs } from "react-router";
import { postThemeCart } from "~/.server/cart";
import { prefixPathWithLocale } from "~/utils/locale";

/**
 * `/cart/add/<variant id>`: adds one of the variant to the cart, then opens
 * the cart page.
 *
 * The add goes through the cart endpoint (`postThemeCart`), so it follows the
 * same rules as an add from the cart drawer. A change Shopify refuses still
 * lands on the cart page, with the cart as it was.
 */
export async function loader({ request, params, context }: LoaderFunctionArgs) {
  const { storefront, customerAccount } = context;
  const { result, headers } = await postThemeCart(
    { request, storefront, customerAccount },
    {
      lines: [
        {
          merchandiseId: `gid://shopify/ProductVariant/${params.variantId}`,
          quantity: 1,
        },
      ],
    },
  );
  if (result.type === "error") {
    console.warn("[cart] add by URL refused:", result.error);
  }
  headers.set("Location", prefixPathWithLocale("/cart", storefront.locale));
  return new Response(null, { status: 303, headers });
}
