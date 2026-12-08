import { useOptimisticVariant } from "~/hooks/use-optimistic-variant";
import { getAdjacentAndFirstAvailableVariants } from "~/utils/product-options";
import {
  createSchema,
  type WeaverseComponentProps,
  useTranslation,
} from "@weaverse/hydrogen/react-router";
import { useLoaderData, useSearchParams } from "react-router";
// import { AddToCartButton } from "~/components/product/add-to-cart-button";
import { SellingPlanSelector } from "~/components/product/selling-plan-selector";
import type { loader as productRouteLoader } from "~/routes/($locale).products.$productHandle";
import { isCombinedListing } from "~/utils/combined-listings";
import { useProductQtyStore } from "./product-quantity-selector";
import { ShopPayButton } from "@shopify/hydrogen/react";

interface ProductATCButtonsProps extends WeaverseComponentProps {
  ref: React.Ref<HTMLDivElement>;
  addToCartText: string;
  addBundleToCartText: string;
  soldOutText: string;
  showShopPayButton: boolean;
}

export default function ProductATCButtons(props: ProductATCButtonsProps) {
  const { t } = useTranslation();
  const {
    ref,
    addToCartText,
    addBundleToCartText,
    soldOutText,
    showShopPayButton,
    ...rest
  } = props;
  const { product, b2bridgeCheckout } =
    useLoaderData<typeof productRouteLoader>();
  const { quantity } = useProductQtyStore();
  const [searchParams] = useSearchParams();
  const sellingPlanId = searchParams.get("selling_plan");

  const selectedVariant = useOptimisticVariant(
    product?.selectedOrFirstAvailableVariant,
    getAdjacentAndFirstAvailableVariants(product),
  );

  const combinedListing = isCombinedListing(product);
  const isBundle = Boolean(product?.isBundle?.requiresComponents);

  if (!product || combinedListing) {
    return null;
  }

  let atcButtonText = t("product.addToCart");
  if (selectedVariant.availableForSale) {
    atcButtonText = isBundle ? addBundleToCartText : addToCartText;
  } else {
    atcButtonText = soldOutText;
  }

  return (
    <div ref={ref} {...rest} className="space-y-2 empty:hidden">
      {!!product.sellingPlanGroups?.nodes?.length && (
        <SellingPlanSelector
          sellingPlanGroups={product.sellingPlanGroups}
          selectedSellingPlanId={sellingPlanId}
        />
      )}
      {/* TODO: Uncomment when not using Variant List
      <AddToCartButton
        disabled={!selectedVariant?.availableForSale}
        lines={[
          {
            merchandiseId: selectedVariant?.id,
            quantity,
            selectedVariant,
            sellingPlanId: sellingPlanId || undefined,
          },
        ]}
        data-test="add-to-cart"
        className="w-full uppercase"
      >
        {atcButtonText}
      </AddToCartButton>
      */}
      {showShopPayButton &&
        !b2bridgeCheckout &&
        selectedVariant?.availableForSale && (
          // Links to `/cart/<id>:<qty>?payment=shop_pay` on this storefront,
          // which Hydrogen redirects to Shopify's own checkout at Shopify's
          // price. Guests only: a buyer B2Bridge charges pays from the cart,
          // and `server.ts` keeps such a link from reaching checkout for them.
          <ShopPayButton
            width="100%"
            variants={[{ id: selectedVariant.id, quantity }]}
          />
        )}
    </div>
  );
}

export const schema = createSchema({
  type: "mp--atc-buttons",
  title: "Buy buttons",
  limit: 1,
  enabledOn: {
    pages: ["PRODUCT"],
  },
  settings: [
    {
      group: "General",
      inputs: [
        {
          type: "text",
          label: "Add to cart text",
          name: "addToCartText",
          defaultValue: "Add to cart",
          placeholder: "Add to cart",
        },
        {
          type: "text",
          label: "Bundle add to cart text",
          name: "addBundleToCartText",
          defaultValue: "Add bundle to cart",
          placeholder: "Add bundle to cart",
          helpText:
            "Apply if the product is a bundled product. Learn more about <a href='https://shopify.dev/docs/apps/build/product-merchandising/bundles' target='_blank'>Shopify product bundles</a>.",
        },
        {
          type: "text",
          label: "Sold out text",
          name: "soldOutText",
          defaultValue: "Sold out",
          placeholder: "Sold out",
        },
        {
          type: "switch",
          label: "Show Shop Pay button",
          name: "showShopPayButton",
          defaultValue: false,
        },
      ],
    },
  ],
});
