import type { CurrencyCode } from "@shopify/hydrogen/storefront-api-types";
import {
  useThemeSettings,
  useTranslation,
} from "@weaverse/hydrogen/react-router";
import clsx from "clsx";
import { useB2BPricing } from "~/components/cart/b2b-cart-pricing";
import { useCartMutating } from "~/components/cart/cart-store";
import { Money } from "~/components/money";
import { Skeleton } from "~/components/skeleton";

interface FreeShippingProgressBarProps {
  /** The cart store's `cost`; only the subtotal is read. */
  cost: { subtotalAmount?: { amount: string; currencyCode: string } | null };
  className?: string;
}

export function FreeShippingProgressBar({
  cost,
  className,
}: FreeShippingProgressBarProps) {
  const { t } = useTranslation();
  const { enableFreeShippingProgressBar, freeShippingThreshold } =
    useThemeSettings();
  // Free shipping is decided at checkout on what the buyer actually pays, so
  // measuring progress against Shopify's prices would congratulate a wholesale
  // buyer on a threshold their order has not reached.
  const { state: b2bState, awaitingB2BPrices, stale } = useB2BPricing();
  const cartMutating = useCartMutating();

  if (!(enableFreeShippingProgressBar && freeShippingThreshold)) {
    return null;
  }

  if (b2bState?.status === "unavailable") {
    return null;
  }

  const priced = b2bState?.status === "priced" ? b2bState : null;
  if (
    cartMutating ||
    awaitingB2BPrices ||
    stale ||
    !b2bState ||
    (!priced && !cost?.subtotalAmount?.currencyCode)
  ) {
    return (
      <div className={clsx("space-y-2", className)}>
        <Skeleton className="h-1 w-full rounded" />
        <Skeleton className="h-4 w-2/3 rounded" />
      </div>
    );
  }

  const subtotalAmount = priced
    ? priced.subtotal
    : Number(cost?.subtotalAmount?.amount || 0);
  const currencyCode = (priced?.currency ||
    cost?.subtotalAmount?.currencyCode ||
    "USD") as CurrencyCode;

  const threshold = Number(freeShippingThreshold);
  const remaining = Math.max(0, threshold - subtotalAmount);
  const progress = Math.min(100, (subtotalAmount / threshold) * 100);
  const hasReachedFreeShipping = remaining <= 0;

  // Both strings are edited per locale through `translation-key` settings, so
  // they come from the catalogue rather than a shared theme setting.
  const message = hasReachedFreeShipping
    ? t("cart.freeShippingReached")
    : t("cart.freeShippingProgress");

  return (
    <div className={clsx("space-y-2", className)}>
      {/* progress bar */}
      <div className="h-[4px] w-full bg-(--color-line-subtle) relative overflow-hidden rounded">
        <div
          className="absolute left-0 top-0 h-full bg-(--color-line) transition-all duration-300 rounded"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="text-sm text-body">
        {hasReachedFreeShipping ? (
          message
        ) : (
          <>
            {message.split("{{amount}}")[0]}
            <span className="font-semibold inline-block">
              <Money
                data={{
                  amount: String(remaining),
                  currencyCode,
                }}
                withoutTrailingZeros
              />
            </span>
            {message.split("{{amount}}")[1]}
          </>
        )}
      </div>
    </div>
  );
}
