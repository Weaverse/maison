import type {
  OptimisticCartLineInput,
  ShopifyAddToCartPayload,
  ShopifyPageViewPayload,
} from "@shopify/hydrogen";
import {
  AnalyticsEventName,
  CartForm,
  getClientBrowserParameters,
  sendShopifyAnalytics,
} from "@shopify/hydrogen";
import { useTranslation } from "@weaverse/hydrogen/react-router";
import { useEffect, useMemo } from "react";
import type { FetcherWithComponents } from "react-router";
import { Await, useMatches, useRouteLoaderData } from "react-router";
import type { ProductQuery } from "~/graphql/queries";
import type { ProductVariantFragment } from "~/graphql/fragments";
import { Button } from "~/components/button";
import { B2BPricingProvider } from "~/components/cart/b2b-cart-pricing";
import { toggleCartDrawer } from "~/components/layout/cart-drawer";
import { usePrefixPathWithLocale } from "~/hooks/use-prefix-path-with-locale";
import type { RootLoader } from "~/root";
import { cn } from "~/utils/cn";
import { DEFAULT_LOCALE } from "~/utils/const";
import {
  VARIANT_GRID_DESKTOP,
  VARIANT_GRID_DESKTOP_COMPACT,
  VARIANT_GRID_TABLET,
} from "./grid";
import { Subtotal } from "./subtotal";
import { VariantRow } from "./variant-row";

type Product = NonNullable<ProductQuery["product"]>;

interface VariantListItemsProps {
  variants: ProductVariantFragment[];
  product: Product;
}

interface VariantQuantity {
  [variantId: string]: number;
}

export function VariantListItems({ variants, product }: VariantListItemsProps) {
  const { t } = useTranslation();
  const rootData = useRouteLoaderData<RootLoader>("root");
  const sellingPlanGroups = product.sellingPlanGroups || { nodes: [] };

  return (
    <Await resolve={rootData.cart}>
      {(resolvedCart) => (
        // The variant list shows per-unit prices, line totals and a subtotal,
        // so it reads the same prices the cart does rather than Shopify's.
        <B2BPricingProvider cart={resolvedCart}>
          <div>
            {/* mobile layout */}
            <div className="space-y-6 md:hidden">
              <div className="border-b border-line-subtle py-3">
                <p className="font-semibold text-sm">{t("product.variants")}</p>
              </div>
              <div className="space-y-6">
                {variants.map((variant) => (
                  <VariantRow
                    key={variant.id}
                    variant={variant}
                    cart={resolvedCart}
                    productId={product.id}
                    sellingPlanGroups={sellingPlanGroups}
                  />
                ))}
              </div>
            </div>

            <div className="md:hidden mt-6">
              <Subtotal
                cart={resolvedCart}
                variants={variants}
                productId={product.id}
                hasPurchaseMethod={sellingPlanGroups?.nodes?.length > 0}
              />
            </div>

            {/* tablet layout */}
            <div className="hidden md:block xl:hidden space-y-6">
              <div className="space-y-4">
                {/* Three tracks, matching `VariantRow`'s tablet grid. The design
                  draws a fourth QUANTITY column with its label at opacity 0 and
                  spans the row's variant cell across it; both shapes place Price
                  and Variant Price identically, so the two grids are kept on one
                  template rather than two. */}
                <div
                  className={cn(
                    "grid gap-6 border-b border-line-subtle py-3",
                    VARIANT_GRID_TABLET,
                  )}
                >
                  <div className="font-semibold text-base text-body-subtle uppercase">
                    {t("product.variant")}
                  </div>
                  <div className="font-semibold text-base text-body-subtle uppercase text-center">
                    {t("product.unitPrice")}
                  </div>
                  <div className="font-semibold text-base text-body-subtle uppercase text-right">
                    {t("product.variantPrice")}
                  </div>
                </div>
                <div className="space-y-6">
                  {variants.map((variant) => (
                    <VariantRow
                      key={variant.id}
                      variant={variant}
                      cart={resolvedCart}
                      productId={product.id}
                      sellingPlanGroups={sellingPlanGroups}
                    />
                  ))}
                </div>
              </div>

              <Subtotal
                cart={resolvedCart}
                variants={variants}
                productId={product.id}
                hasPurchaseMethod={sellingPlanGroups?.nodes?.length > 0}
              />
            </div>

            {/* desktop layout */}
            <div className="hidden xl:block space-y-6">
              <div className="space-y-6">
                {sellingPlanGroups?.nodes?.length > 0 ? (
                  <div
                    className={cn(
                      "grid gap-6 border-b border-line-subtle py-3",
                      VARIANT_GRID_DESKTOP,
                    )}
                  >
                    <div className="font-semibold text-base text-body-subtle uppercase">
                      {t("product.variant")}
                    </div>
                    <div className="font-semibold text-base text-body-subtle uppercase text-center">
                      {t("product.purchaseMethod")}
                    </div>
                    <div className="font-semibold text-base text-body-subtle uppercase text-center">
                      {t("product.quantity")}
                    </div>
                    <div className="font-semibold text-base text-body-subtle uppercase text-center">
                      {t("product.unitPrice")}
                    </div>
                    <div className="font-semibold text-base text-body-subtle uppercase text-right">
                      {t("product.variantPrice")}
                    </div>
                  </div>
                ) : (
                  <div
                    className={cn(
                      "grid gap-6 border-b border-line-subtle py-3",
                      VARIANT_GRID_DESKTOP_COMPACT,
                    )}
                  >
                    <div className="font-semibold text-base text-body-subtle uppercase">
                      {t("product.variant")}
                    </div>
                    <div className="font-semibold text-base text-body-subtle uppercase text-center">
                      {t("product.quantity")}
                    </div>
                    <div className="font-semibold text-base text-body-subtle uppercase text-center">
                      {t("product.unitPrice")}
                    </div>
                    <div className="font-semibold text-base text-body-subtle uppercase text-right">
                      {t("product.variantPrice")}
                    </div>
                  </div>
                )}
                <div className="space-y-6">
                  {variants.map((variant) => (
                    <VariantRow
                      key={variant.id}
                      variant={variant}
                      cart={resolvedCart}
                      productId={product.id}
                      sellingPlanGroups={sellingPlanGroups}
                    />
                  ))}
                </div>
              </div>

              <Subtotal
                cart={resolvedCart}
                variants={variants}
                productId={product.id}
                hasPurchaseMethod={sellingPlanGroups?.nodes?.length > 0}
              />
            </div>
          </div>
        </B2BPricingProvider>
      )}
    </Await>
  );
}

function usePageAnalytics({ hasUserConsent }: { hasUserConsent: boolean }) {
  const matches = useMatches();

  return useMemo(() => {
    const data: Record<string, unknown> = {};
    for (const match of matches) {
      const eventData = match?.data as Record<string, unknown>;
      if (eventData) {
        eventData.analytics && Object.assign(data, eventData.analytics);
        const selectedLocale =
          (eventData.selectedLocale as typeof DEFAULT_LOCALE) || DEFAULT_LOCALE;
        Object.assign(data, {
          currency: selectedLocale.currency,
          acceptedLanguage: selectedLocale.language,
        });
      }
    }

    return {
      ...data,
      hasUserConsent,
    } as unknown as ShopifyPageViewPayload;
  }, [matches, hasUserConsent]);
}

function AddToCartAnalytics({
  fetcher,
  children,
}: {
  fetcher: FetcherWithComponents<any>;
  children: React.ReactNode;
}) {
  const fetcherData = fetcher.data;
  const formData = fetcher.formData;
  const pageAnalytics = usePageAnalytics({ hasUserConsent: true });

  useEffect(() => {
    if (formData) {
      const cartData: Record<string, unknown> = {};
      const cartInputs = CartForm.getFormInput(formData);

      try {
        if (cartInputs.inputs.analytics) {
          const dataInForm: unknown = JSON.parse(
            String(cartInputs.inputs.analytics),
          );
          Object.assign(cartData, dataInForm);
        }
      } catch {
        // do nothing
      }

      if (Object.keys(cartData).length && fetcherData) {
        const addToCartPayload: ShopifyAddToCartPayload = {
          ...getClientBrowserParameters(),
          ...pageAnalytics,
          ...cartData,
          cartId: fetcherData.cart.id,
        };

        sendShopifyAnalytics({
          eventName: AnalyticsEventName.ADD_TO_CART,
          payload: addToCartPayload,
        });
      }
    }
  }, [fetcherData, formData, pageAnalytics]);

  return <>{children}</>;
}

function AddAllToCartButton({ lines }: { lines: OptimisticCartLineInput[] }) {
  const { t } = useTranslation();
  const cartAction = usePrefixPathWithLocale("/cart");
  return (
    <CartForm
      route={cartAction}
      inputs={{ lines }}
      action={CartForm.ACTIONS.LinesAdd}
    >
      {(fetcher: FetcherWithComponents<any>) => {
        return (
          <AddToCartAnalytics fetcher={fetcher}>
            <Button
              type="submit"
              className="w-auto min-w-[200px] uppercase"
              disabled={fetcher.state !== "idle"}
              onClick={() => toggleCartDrawer(true)}
            >
              {t("cart.viewCart")}
            </Button>
          </AddToCartAnalytics>
        );
      }}
    </CartForm>
  );
}
