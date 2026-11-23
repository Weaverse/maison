import { useTranslation } from "@weaverse/hydrogen/react-router";
import type { ProductQuery } from "~/graphql/queries";
import type { ProductVariantFragment } from "~/graphql/fragments";
import { B2BPricingProvider } from "~/components/cart/b2b-cart-pricing";
import { cn } from "~/utils/cn";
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
  const sellingPlanGroups = product.sellingPlanGroups || { nodes: [] };

  return (
    // The variant list shows per-unit prices, line totals and a subtotal, so
    // it reads the same prices the cart does rather than Shopify's.
    <B2BPricingProvider>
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
                productId={product.id}
                sellingPlanGroups={sellingPlanGroups}
              />
            ))}
          </div>
        </div>

        <div className="md:hidden mt-6">
          <Subtotal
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
                  productId={product.id}
                  sellingPlanGroups={sellingPlanGroups}
                />
              ))}
            </div>
          </div>

          <Subtotal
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
                  productId={product.id}
                  sellingPlanGroups={sellingPlanGroups}
                />
              ))}
            </div>
          </div>

          <Subtotal
            variants={variants}
            productId={product.id}
            hasPurchaseMethod={sellingPlanGroups?.nodes?.length > 0}
          />
        </div>
      </div>
    </B2BPricingProvider>
  );
}
