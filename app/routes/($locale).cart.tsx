import { useTranslation } from "@weaverse/hydrogen/react-router";
import { useSearchParams } from "react-router";
import { Cart } from "~/components/cart/cart";
import { useCartData } from "~/components/cart/cart-store";
import { CartView } from "~/components/root/analytics-views";
import {
  CART_LINK_UNCONFIRMED_PARAM,
  CART_LINK_UNCONFIRMED_VALUE,
} from "~/utils/cart";

/**
 * The cart page.
 *
 * It reads the cart store, which the root loader seeds with the shopper's
 * cart, so the page renders the cart on the server, with or without
 * JavaScript. Every change goes to the cart endpoint (`/api/cart`); the
 * classic `CartForm` action that lived here is gone.
 */
export default function CartRoute() {
  const { t } = useTranslation();
  // Seeded by the root loader, so the cart is already loaded on first render.
  const cart = useCartData();
  const [searchParams] = useSearchParams();
  // A cart link whose change Shopify did not confirm (`addPermalinkToCurrentCart`).
  const linkUnconfirmed =
    searchParams.get(CART_LINK_UNCONFIRMED_PARAM) ===
    CART_LINK_UNCONFIRMED_VALUE;

  return (
    <>
      <div className="px-3 py-6 md:px-6 md:py-12 lg:px-16 bg-[#F2F0EE]">
        <div className="mx-auto w-full max-w-(--page-width)">
          <h1 className="mb-8 font-serif text-[28px] font-normal leading-[1.1] tracking-[-0.02em] md:text-[37px]">
            {t("cart.title")}
          </h1>
          {linkUnconfirmed && (
            <output className="mb-6 block text-sm text-body-subtle">
              {t("cart.linkUnconfirmed")}
            </output>
          )}
          <Cart layout="page" />
        </div>
      </div>
      <CartView cart={cart} ready />
    </>
  );
}
