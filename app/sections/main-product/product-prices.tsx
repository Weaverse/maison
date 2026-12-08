import { useOptimisticVariant } from "~/hooks/use-optimistic-variant";
import { getAdjacentAndFirstAvailableVariants } from "~/utils/product-options";
import {
  createSchema,
  type WeaverseComponentProps,
  useTranslation,
} from "@weaverse/hydrogen/react-router";
import { useLoaderData, useSearchParams } from "react-router";
import {
  B2BPriceUnavailable,
  useB2BPriceUnavailable,
} from "~/components/product/b2b-price-unavailable";
import { VariantPrices } from "~/components/product/variant-prices";
import type { loader as productRouteLoader } from "~/routes/($locale).products.$productHandle";
import { isCombinedListing } from "~/utils/combined-listings";
import { Money } from "~/components/money";

interface ProductPricesProps extends WeaverseComponentProps {
  ref: React.Ref<HTMLDivElement>;
  showCompareAtPrice: boolean;
}

function SellingPlanPrice({
  price,
  sellingPlan,
}: {
  price: { amount: string; currencyCode: string };
  sellingPlan: {
    priceAdjustments: {
      adjustmentValue: {
        adjustmentPercentage?: number;
        adjustmentAmount?: { amount: string; currencyCode: string };
        price?: { amount: string; currencyCode: string };
      };
    }[];
  };
}) {
  const priceAdjustment = sellingPlan?.priceAdjustments?.[0];
  const adjustmentValue = priceAdjustment?.adjustmentValue;

  if (!adjustmentValue) {
    return <Money withoutTrailingZeros data={price as any} />;
  }

  // Fixed price
  if ("price" in adjustmentValue && adjustmentValue.price) {
    return <Money withoutTrailingZeros data={adjustmentValue.price as any} />;
  }

  // Fixed amount off
  if (
    "adjustmentAmount" in adjustmentValue &&
    adjustmentValue.adjustmentAmount
  ) {
    const adjustedPrice = {
      amount: String(
        Number(price.amount) - Number(adjustmentValue.adjustmentAmount.amount),
      ),
      currencyCode: price.currencyCode,
    };
    return <Money withoutTrailingZeros data={adjustedPrice as any} />;
  }

  // Percentage off
  if (
    "adjustmentPercentage" in adjustmentValue &&
    adjustmentValue.adjustmentPercentage
  ) {
    const adjustedPrice = {
      amount: String(
        Number(price.amount) * (1 - adjustmentValue.adjustmentPercentage / 100),
      ),
      currencyCode: price.currencyCode,
    };
    return <Money withoutTrailingZeros data={adjustedPrice as any} />;
  }

  return <Money withoutTrailingZeros data={price as any} />;
}

export default function ProductPrices(props: ProductPricesProps) {
  const { t } = useTranslation();
  const { ref, showCompareAtPrice, ...rest } = props;
  const { product } = useLoaderData<typeof productRouteLoader>();
  const [searchParams] = useSearchParams();
  const sellingPlanId = searchParams.get("selling_plan");

  const selectedVariant = useOptimisticVariant(
    product?.selectedOrFirstAvailableVariant,
    getAdjacentAndFirstAvailableVariants(product),
  );

  const combinedListing = isCombinedListing(product);
  const b2bPriceUnavailable = useB2BPriceUnavailable();

  if (!product) {
    return null;
  }

  // The variants carry Shopify's prices, not this buyer's.
  if (b2bPriceUnavailable) {
    return (
      <div ref={ref} {...rest}>
        <B2BPriceUnavailable />
      </div>
    );
  }

  // Find the selected selling plan
  const selectedSellingPlan = sellingPlanId
    ? product.sellingPlanGroups?.nodes
        ?.flatMap(
          (group: { sellingPlans: { nodes: { id: string }[] } }) =>
            group.sellingPlans.nodes,
        )
        .find((plan: { id: string }) => plan.id === sellingPlanId)
    : null;

  // The price is set in the serif, like every other price in the theme —
  // `single-product` renders the same component with the same colour that way.
  // The "From"/"To" labels stay in the body font, as the design shows.
  return (
    <div ref={ref} {...rest}>
      {combinedListing ? (
        <div className="flex gap-2 text-2xl/none text-body-subtle">
          <span className="flex gap-1">
            {t("product.from")}
            <VariantPrices
              className="font-serif"
              variant={{ price: product.priceRange.minVariantPrice }}
              showCompareAtPrice={false}
            />
          </span>
          <span className="flex gap-1">
            To
            <VariantPrices
              className="font-serif"
              variant={{ price: product.priceRange.maxVariantPrice }}
              showCompareAtPrice={false}
            />
          </span>
        </div>
      ) : selectedSellingPlan && selectedVariant?.price ? (
        <div className="flex items-center gap-2 font-serif text-2xl/none text-body-subtle">
          <SellingPlanPrice
            price={selectedVariant.price}
            sellingPlan={selectedSellingPlan as any}
          />
          <span className="text-sm line-through text-body-subtle/60">
            <Money withoutTrailingZeros data={selectedVariant.price} />
          </span>
        </div>
      ) : (
        <div className="text-2xl/none text-body-subtle">
          {product.priceRange?.minVariantPrice?.amount !==
          product.priceRange?.maxVariantPrice?.amount ? (
            <span className="flex gap-2 items-baseline">
              <span className="text-sm">{t("product.from")}</span>
              <VariantPrices
                className="font-serif"
                variant={selectedVariant}
                showCompareAtPrice={showCompareAtPrice}
              />
            </span>
          ) : (
            <VariantPrices
              variant={selectedVariant}
              showCompareAtPrice={showCompareAtPrice}
              className="font-serif text-2xl/none text-body-subtle"
            />
          )}
        </div>
      )}
    </div>
  );
}

export const schema = createSchema({
  type: "mp--prices",
  title: "Prices",
  limit: 1,
  enabledOn: {
    pages: ["PRODUCT"],
  },
  settings: [
    {
      group: "General",
      inputs: [
        {
          type: "switch",
          label: "Show compare at price",
          name: "showCompareAtPrice",
          defaultValue: true,
        },
      ],
    },
  ],
});
