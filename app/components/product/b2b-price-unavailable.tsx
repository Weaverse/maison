import { useTranslation } from "@weaverse/hydrogen/react-router";
import { useRouteLoaderData } from "react-router";
import type { loader as productRouteLoader } from "~/routes/($locale).products.$productHandle";
import { cn } from "~/utils/cn";

const PRODUCT_ROUTE_ID = "routes/($locale).products.$productHandle";

/**
 * B2Bridge prices this buyer, but could not be asked on this product page
 * (`b2bridgePriceUnavailable`). The variants then still carry Shopify's
 * prices, which are not what the buyer pays, so a price that did not come from
 * B2Bridge must not be shown. `false` outside the product page.
 */
export function useB2BPriceUnavailable(): boolean {
  const data = useRouteLoaderData<typeof productRouteLoader>(PRODUCT_ROUTE_ID);
  return Boolean(data?.b2bridgePriceUnavailable);
}

/** Shown where the buyer's price would be. */
export function B2BPriceUnavailable({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <span className={cn("text-body-subtle text-sm", className)}>
      {t("product.b2bPriceUnavailable")}
    </span>
  );
}
