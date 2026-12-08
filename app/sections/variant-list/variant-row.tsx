import {
  InfoIcon,
  MinusIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import * as Popover from "@radix-ui/react-popover";
import {
  useThemeSettings,
  useTranslation,
} from "@weaverse/hydrogen/react-router";
import { useEffect, useRef, useState } from "react";
import type {
  ProductVariantFragment,
  SellingPlanGroupFragment,
} from "~/graphql/fragments";
import {
  useB2BLinePrice,
  useB2BPricing,
  useB2BProductRate,
  useProductRecalculating,
} from "~/components/cart/b2b-cart-pricing";
import {
  addCartLines,
  beginPendingCartAdd,
  isOptimisticLine,
  setCartLineQuantity,
  useCartData,
  useSettledCart,
} from "~/components/cart/cart-store";
import { Image } from "~/components/image";
import {
  B2BPriceUnavailable,
  useB2BPriceUnavailable,
} from "~/components/product/b2b-price-unavailable";
import { PurchaseMethodDropdown } from "~/components/product/purchase-method-dropdown";
import { Skeleton } from "~/components/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "~/components/tooltip";
import {
  desktopVariantGrid,
  VARIANT_GRID_TABLET,
} from "~/sections/variant-list/grid";
import { cn } from "~/utils/cn";
import {
  calculateSellingPlanPrice,
  getSellingPlanById,
} from "~/utils/selling-plan-utils";
import { Money } from "~/components/money";

const CLICK_DEBOUNCE_MS = 300;

interface VariantRowProps {
  variant: ProductVariantFragment;
  /** The product these variants belong to; tiers are reached on its total. */
  productId: string;
  sellingPlanGroups: { nodes: SellingPlanGroupFragment[] };
}

type MoneyData = React.ComponentProps<typeof Money>["data"];

/**
 * A price, with the price it replaced struck through beside it.
 *
 * Volume tiers are easy to miss: the number simply changes when the quantity
 * crosses a threshold, and nothing says it has. Showing what the unit used to
 * cost makes the saving legible at the moment it is earned, in the same shape
 * the cart already uses for an applied discount.
 */
function PriceWithCompare({
  price,
  compareAt,
  recalculating,
  unavailable,
  align = "unit",
}: {
  price: MoneyData;
  compareAt: MoneyData | null;
  /** The figures shown belong to the previous quantity. */
  recalculating?: boolean;
  /** `price` is Shopify's and B2Bridge's could not be had: show neither. */
  unavailable?: boolean;
  align?: "unit" | "total";
}) {
  const { saleBadgeColor } = useThemeSettings();

  if (unavailable) {
    return <B2BPriceUnavailable />;
  }

  const settled = (
    <>
      {compareAt && (
        <span
          className="font-normal line-through"
          style={{ color: saleBadgeColor }}
        >
          <Money data={compareAt} as="span" withoutTrailingZeros />
        </span>
      )}
      <Money data={price} as="span" withoutTrailingZeros />
    </>
  );

  if (!recalculating) {
    if (!compareAt) {
      return settled;
    }
    return (
      <span className="inline-flex items-baseline gap-1.5">{settled}</span>
    );
  }

  // The placeholder is laid over the figures it replaces rather than swapped
  // in for them: keeping the old content in flow but invisible holds the cell
  // at exactly its own size, so the column does not jump while the price is
  // worked out.
  //
  // Keep the price's original width in flow. The 64px placeholder is anchored
  // toward the inside of its column, so a narrow $0 price does not make the
  // Quick Shop panel horizontally scrollable while prices load.
  return (
    <span className="relative block">
      <span className="invisible block" aria-hidden="true">
        {settled}
      </span>
      <span className="absolute inset-0">
        <Skeleton
          as="span"
          className={cn(
            "absolute top-0 h-full w-16 rounded",
            align === "total"
              ? "right-0"
              : "left-0 md:left-1/2 md:-translate-x-1/2",
          )}
          aria-label="Updating price"
        />
      </span>
    </span>
  );
}

export function VariantRow({
  variant,
  productId,
  sellingPlanGroups,
}: VariantRowProps) {
  const { t } = useTranslation();
  const { bundleBadgeColor } = useThemeSettings();
  // The cart Shopify confirmed: the B2B price is looked up by its line ids.
  const resolvedCart = useSettledCart();

  const initialCartLine = resolvedCart?.lines?.nodes?.find(
    (line) => line.merchandise.id === variant.id,
  );

  const initialPlanId =
    initialCartLine?.sellingPlanAllocation?.sellingPlan?.id || null;
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(
    initialPlanId,
  );

  const activeCartLine = resolvedCart?.lines?.nodes?.find((line) => {
    const isVariantMatch = line.merchandise.id === variant.id;
    const linePlanId = line.sellingPlanAllocation?.sellingPlan?.id || null;
    const isPlanMatch = linePlanId === selectedPlanId;
    return isVariantMatch && isPlanMatch;
  });

  const b2bLine = useB2BLinePrice(activeCartLine?.id ?? "");
  const { state: b2bState } = useB2BPricing();
  // The whole product: a tier is reached on its combined quantity, so moving
  // one row reprices every row in the table, including the ones at zero that
  // would join at the new price.
  const recalculating = useProductRecalculating(productId);
  const productRate = useB2BProductRate(productId);
  const b2bCurrency = b2bState?.status === "priced" ? b2bState.currency : null;
  const loaderPriceUnavailable = useB2BPriceUnavailable();

  const variantTitle = variant.title === "Default Title" ? "" : variant.title;

  const isLowStock =
    variant.quantityAvailable !== null &&
    variant.quantityAvailable !== undefined &&
    variant.quantityAvailable > 0 &&
    variant.quantityAvailable <= 10;
  const isOutOfStock = !variant.availableForSale;

  let basePrice = activeCartLine
    ? activeCartLine.cost?.amountPerQuantity
    : variant.price;
  let unitPrice = basePrice;

  if (selectedPlanId && variant.price) {
    const selectedPlan = getSellingPlanById(sellingPlanGroups, selectedPlanId);
    if (selectedPlan) {
      unitPrice = calculateSellingPlanPrice(variant.price, selectedPlan) as any;
    }
  }

  let totalPrice = activeCartLine?.cost?.totalAmount || {
    amount: "0",
    currencyCode: variant.price?.currencyCode as any,
  };

  // A variant sitting in the cart is priced by B2Bridge, and its tier depends
  // on the quantity — so the per-unit figure here moves with the stepper
  // rather than staying at the list price. A variant at quantity zero is not
  // in the cart and has no B2B price to show.
  //
  // Selling plans are left alone: a subscription price is Shopify's to
  // compute, and B2Bridge's cart pricing does not model one.
  let compareUnitPrice: MoneyData | null = null;
  let compareTotalPrice: MoneyData | null = null;

  if (b2bLine && !selectedPlanId) {
    const currencyCode = b2bCurrency as typeof variant.price.currencyCode;
    unitPrice = { amount: String(b2bLine.unitPrice), currencyCode };
    if (activeCartLine) {
      totalPrice = {
        amount: String(b2bLine.unitPrice * activeCartLine.quantity),
        currencyCode,
      };
    }

    // Only once a tier has actually taken effect. Below the first threshold
    // B2Bridge returns Shopify's own price for both figures, and striking
    // through a number equal to the one beside it reads as a saving that is
    // not there.
    if (b2bLine.unitPrice < b2bLine.originalUnitPrice) {
      compareUnitPrice = {
        amount: String(b2bLine.originalUnitPrice),
        currencyCode,
      };
      if (activeCartLine) {
        compareTotalPrice = {
          amount: String(b2bLine.originalUnitPrice * activeCartLine.quantity),
          currencyCode,
        };
      }
    }
  } else if (productRate && !selectedPlanId && variant.price) {
    // Not in the cart, but a sibling variant has already taken this product
    // past a tier. Leaving the list price here reads as "this one is
    // excluded" next to a sibling that is plainly discounted, when in fact
    // B2Bridge would price it at the same rate the moment it is added.
    //
    // Measured against Shopify's price, not against `variant.price`: the PDP
    // loader has already replaced that with B2Bridge's base price, and a rate
    // that includes the base discount applied to a number that already
    // carries it discounts the base twice. On the measured 3% base + 5% tier
    // rule that showed 290.51 where B2Bridge charges 299.49.
    const original = (variant as { b2bOriginalPrice?: MoneyData })
      .b2bOriginalPrice;
    const listMoney = original ?? variant.price;
    const list = Number(listMoney.amount);
    const { currencyCode } = variant.price;
    unitPrice = {
      amount: (Math.round(list * (1 - productRate) * 100) / 100).toFixed(2),
      currencyCode,
    };
    compareUnitPrice = { amount: listMoney.amount, currencyCode };
  }

  // The product page could not get this buyer's B2Bridge prices, so
  // `variant.price` (and a cart line's own cost) is Shopify's. Only a figure
  // B2Bridge produced may stand: the cart's B2B line price, or its product
  // rate. Subscriptions are priced by Shopify either way, as above.
  const fromB2Bridge = Boolean(
    !selectedPlanId && (b2bLine || (productRate && variant.price)),
  );
  const priceUnavailable =
    loaderPriceUnavailable && !selectedPlanId && !fromB2Bridge;

  return (
    <div className={cn(isOutOfStock && "opacity-50")}>
      {/* mobile layout */}
      <div className="space-y-4 md:hidden">
        <div className="flex gap-[14px]">
          {variant.image && (
            <Image
              data={variant.image}
              width={99}
              height={99}
              className="h-[99px] w-[99px] object-cover rounded-xl border border-(--color-line-subtle)"
              alt={variant.image.altText || variantTitle}
            />
          )}
          <div className="flex flex-col justify-start gap-1">
            <div className="font-semibold text-sm">{variantTitle}</div>
            <div className="text-sm text-body/70">SKU: {variant.sku}</div>
            {isOutOfStock ? (
              <div className="text-sm text-red-600 font-medium">
                {t("product.outOfStock")}
              </div>
            ) : isLowStock ? (
              <div className="flex items-center gap-1 text-sm text-orange-600">
                <InfoIcon size={14} />
                <span>{t("product.lowInStock")}</span>
              </div>
            ) : (
              <div
                className="text-sm flex gap-1 items-center"
                style={{ color: bundleBadgeColor }}
              >
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: bundleBadgeColor }}
                />
                <span>{t("search.inStock")}</span>
              </div>
            )}
            <div className="text-sm">
              <PriceWithCompare
                price={unitPrice}
                compareAt={compareUnitPrice}
                recalculating={recalculating}
                unavailable={priceUnavailable}
              />
            </div>
          </div>
        </div>

        {sellingPlanGroups.nodes.length > 0 ? (
          <>
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1 max-w-[230px]">
                <PurchaseMethodDropdown
                  sellingPlanGroups={sellingPlanGroups}
                  selectedPlanId={selectedPlanId}
                  onPlanChange={setSelectedPlanId}
                />
              </div>
              <div className="font-bold text-base">
                <PriceWithCompare
                  price={totalPrice}
                  compareAt={compareTotalPrice}
                  recalculating={recalculating}
                  unavailable={priceUnavailable}
                  align="total"
                />
              </div>
            </div>
            <div className="flex justify-start items-center">
              <QuantityUpdateButtons
                variant={variant}
                selectedPlanId={selectedPlanId}
                productId={productId}
              />
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between">
            <div className="flex justify-start items-center">
              <QuantityUpdateButtons
                variant={variant}
                selectedPlanId={selectedPlanId}
                productId={productId}
              />
            </div>
            <div className="font-bold text-base text-right">
              <PriceWithCompare
                price={totalPrice}
                compareAt={compareTotalPrice}
                recalculating={recalculating}
                unavailable={priceUnavailable}
                align="total"
              />
            </div>
          </div>
        )}
      </div>

      {/* tablet layout */}
      <div
        className={cn(
          "hidden md:grid xl:hidden gap-6 items-center",
          VARIANT_GRID_TABLET,
        )}
      >
        <div className="flex min-w-0 items-start gap-3.5">
          {variant.image && (
            <Image
              data={variant.image}
              width={99}
              height={99}
              className="h-[99px] w-[99px] shrink-0 object-cover rounded-xl border border-(--color-line-subtle)"
              alt={variant.image.altText || variantTitle}
            />
          )}
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-4">
            <div className="space-y-1">
              <div className="font-semibold text-base">{variantTitle}</div>
              <div className="text-base">SKU: {variant.sku}</div>
              {isOutOfStock ? (
                <div className="font-medium text-[12px] text-red-600">
                  {t("product.outOfStock")}
                </div>
              ) : isLowStock ? (
                <div className="flex items-center gap-1.5 text-[12px] text-orange-600">
                  <InfoIcon size={14} />
                  <span>{t("product.lowInStock")}</span>
                </div>
              ) : (
                <div
                  className="flex items-center gap-1.5 text-[12px]"
                  style={{ color: bundleBadgeColor }}
                >
                  <span
                    className="size-1.5 rounded-full"
                    style={{ backgroundColor: bundleBadgeColor }}
                  />
                  <span>{t("search.inStock")}</span>
                </div>
              )}
            </div>
            {sellingPlanGroups.nodes.length > 0 && (
              <div className="w-full max-w-[230px]">
                <PurchaseMethodDropdown
                  sellingPlanGroups={sellingPlanGroups}
                  selectedPlanId={selectedPlanId}
                  onPlanChange={setSelectedPlanId}
                />
              </div>
            )}
            <QuantityUpdateButtons
              variant={variant}
              selectedPlanId={selectedPlanId}
              productId={productId}
            />
          </div>
        </div>

        <div className="text-center text-base">
          <PriceWithCompare
            price={unitPrice}
            compareAt={compareUnitPrice}
            recalculating={recalculating}
            unavailable={priceUnavailable}
          />
        </div>
        <div className="text-right font-semibold text-base">
          <PriceWithCompare
            price={totalPrice}
            compareAt={compareTotalPrice}
            recalculating={recalculating}
            unavailable={priceUnavailable}
            align="total"
          />
        </div>
      </div>

      {/* desktop layout */}
      <div
        className={cn(
          "hidden xl:grid gap-6 items-center",
          desktopVariantGrid(sellingPlanGroups.nodes.length > 0),
        )}
      >
        <div className="flex items-center gap-3.5">
          {variant.image && (
            <Image
              data={variant.image}
              width={99}
              height={99}
              className="h-[99px] w-[99px] object-cover rounded-xl border border-(--color-line-subtle)"
              alt={variant.image.altText || variantTitle}
            />
          )}
          <div className="space-y-1">
            <div className="font-semibold text-base">{variantTitle}</div>
            <div className="text-base">SKU: {variant.sku}</div>
            {isOutOfStock ? (
              <div className="font-medium text-[12px] text-red-600">
                {t("product.outOfStock")}
              </div>
            ) : isLowStock ? (
              <div className="flex items-center gap-1.5 text-[12px] text-orange-600">
                <InfoIcon size={14} />
                <span>{t("product.lowInStock")}</span>
              </div>
            ) : (
              <div
                className="flex items-center gap-1.5 text-[12px]"
                style={{ color: bundleBadgeColor }}
              >
                <span
                  className="size-1.5 rounded-full"
                  style={{ backgroundColor: bundleBadgeColor }}
                />
                <span>{t("search.inStock")}</span>
              </div>
            )}
          </div>
        </div>

        {sellingPlanGroups.nodes.length > 0 && (
          <div className="flex justify-center">
            <PurchaseMethodDropdown
              sellingPlanGroups={sellingPlanGroups}
              selectedPlanId={selectedPlanId}
              onPlanChange={setSelectedPlanId}
            />
          </div>
        )}

        <div className="flex justify-center">
          <QuantityUpdateButtons
            variant={variant}
            selectedPlanId={selectedPlanId}
            productId={productId}
          />
        </div>
        <div className="text-center text-base">
          <PriceWithCompare
            price={unitPrice}
            compareAt={compareUnitPrice}
            recalculating={recalculating}
            unavailable={priceUnavailable}
          />
        </div>
        <div className="text-right font-semibold text-base">
          <PriceWithCompare
            price={totalPrice}
            compareAt={compareTotalPrice}
            recalculating={recalculating}
            unavailable={priceUnavailable}
            align="total"
          />
        </div>
      </div>
    </div>
  );
}

interface QuantityUpdateButtonsProps {
  variant: ProductVariantFragment;
  selectedPlanId: string | null;
  productId: string;
}

function QuantityUpdateButtons({
  variant,
  selectedPlanId,
  productId,
}: QuantityUpdateButtonsProps) {
  const { t } = useTranslation();
  // Called on the click itself, not left to the cart: the stepper debounces
  // for 300ms before it submits, and the cart says nothing until it does. The
  // figures go to a placeholder on the press, and stay there until the price
  // that lands is the final one — the tier a quantity has just crossed
  // included, so a number on screen is never one the buyer will not be
  // charged.
  let { markRecalculating, markSubmitted, markConfirmed } = useB2BPricing();
  // The store's cart already includes changes Shopify has not confirmed.
  const cart = useCartData();
  const confirmedCart = useSettledCart();
  const increment = variant.quantityRule.increment || 1;
  const isOutOfStock = !variant.availableForSale;

  const activeLine = cart?.lines?.nodes?.find((line) => {
    const isVariantMatch = line.merchandise.id === variant.id;
    const linePlanId = line.sellingPlanAllocation?.sellingPlan?.id || null;
    const isPlanMatch = linePlanId === selectedPlanId;
    return isVariantMatch && isPlanMatch;
  });

  /**
   * This stepper's own cart change is in flight.
   *
   * Changes wait for the previous one rather than overlapping it: the first
   * add can be what creates the cart, and a second add sent before it settles
   * would create another one.
   */
  const [inFlight, setInFlight] = useState(false);

  const serverQuantity = activeLine?.quantity ?? 0;
  const confirmedQuantity =
    confirmedCart?.lines?.nodes?.find((line) => {
      const isVariantMatch = line.merchandise.id === variant.id;
      const linePlanId = line.sellingPlanAllocation?.sellingPlan?.id || null;
      return isVariantMatch && linePlanId === selectedPlanId;
    })?.quantity ?? 0;
  const [pendingDelta, setPendingDelta] = useState(0);
  // Keep the submitted target visible while Standard Actions replaces the
  // pending delta with its optimistic line and then Shopify's confirmed line.
  const [submittedQuantity, setSubmittedQuantity] = useState<number | null>(
    null,
  );
  const submittedCartRef = useRef<typeof confirmedCart>(null);
  /**
   * A removal is in flight.
   *
   * Its own flag rather than the fetcher's state, which this shares with the
   * stepper: `+` and `-` debounce so that a burst of clicks becomes one
   * request, and disabling them for the length of each would take that away.
   * A removal is a single act, and the line it takes out is the one `+` would
   * otherwise be adding back while it goes.
   */
  let [removing, setRemoving] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingAddIntentRef = useRef<(() => void) | null>(null);

  const displayQuantity = Math.max(
    0,
    (submittedQuantity ?? serverQuantity) + pendingDelta,
  );

  function markPendingAddIntent() {
    if (activeLine || pendingAddIntentRef.current) {
      return;
    }
    pendingAddIntentRef.current = beginPendingCartAdd([
      {
        merchandiseId: variant.id,
        quantity: 1,
        ...(selectedPlanId ? { sellingPlanId: selectedPlanId } : {}),
      },
    ]);
  }

  function clearPendingAddIntent() {
    pendingAddIntentRef.current?.();
    pendingAddIntentRef.current = null;
  }

  function submitCart(change: () => Promise<unknown>, target: number) {
    markSubmitted(productId);
    submittedCartRef.current = confirmedCart;
    setSubmittedQuantity(target);
    setInFlight(true);
    const request = change();
    // `addCartLines` has registered the actual pending add synchronously.
    // Hand the placeholder over without an empty-cart frame between them.
    clearPendingAddIntent();
    request
      .catch((error) => {
        // A refusal shows as the store's line error and rolls back on its own;
        // this catches the runtime not being ready.
        console.error("[variant-list] cart change failed:", error);
        setSubmittedQuantity(null);
        markConfirmed(productId);
      })
      .finally(() => setInFlight(false));
  }

  useEffect(() => {
    if (submittedQuantity === null || inFlight) {
      return;
    }
    // A confirmed cart with the requested quantity takes over without a
    // visible change. If Shopify adjusted the quantity, use its new cart.
    if (
      confirmedQuantity === submittedQuantity ||
      (submittedCartRef.current &&
        confirmedCart &&
        confirmedCart !== submittedCartRef.current)
    ) {
      setSubmittedQuantity(null);
      markConfirmed(productId);
    }
  }, [
    confirmedCart,
    confirmedQuantity,
    inFlight,
    submittedQuantity,
    markConfirmed,
    productId,
  ]);

  // Latest-closure ref: reassigned every render so deferred callers (debounce
  // timer, retry effect) always invoke a flush bound to the freshest state.
  const flushRef = useRef<(() => void) | null>(null);
  flushRef.current = () => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (pendingDelta === 0) {
      clearPendingAddIntent();
      return;
    }
    if (inFlight || submittedQuantity !== null) {
      // Wait for the previous change to be confirmed before submitting the
      // clicks collected while it was in flight.
      return;
    }

    const target = Math.max(0, serverQuantity + pendingDelta);

    if (!activeLine || isOptimisticLine(activeLine)) {
      if (pendingDelta > 0) {
        const quantity = pendingDelta;
        submitCart(
          () =>
            addCartLines([
              {
                merchandiseId: variant.id,
                quantity,
                ...(selectedPlanId ? { sellingPlanId: selectedPlanId } : {}),
              },
            ]),
          target,
        );
      }
    } else {
      // `0` removes the line.
      const lineId = activeLine.id;
      submitCart(() => setCartLineQuantity(lineId, target), target);
    }
    setPendingDelta(0);
  };

  function scheduleFlush() {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    debounceRef.current = setTimeout(
      () => flushRef.current?.(),
      CLICK_DEBOUNCE_MS,
    );
  }

  useEffect(() => {
    if (!inFlight) {
      setRemoving(false);
    }
  }, [inFlight]);

  // If a flush was deferred because a change was in flight, retry once it
  // settles.
  useEffect(() => {
    if (
      !inFlight &&
      submittedQuantity === null &&
      pendingDelta !== 0 &&
      !debounceRef.current
    ) {
      flushRef.current?.();
    }
  }, [inFlight, pendingDelta, submittedQuantity]);

  const [inputValue, setInputValue] = useState(String(displayQuantity));

  useEffect(() => {
    setInputValue(String(displayQuantity));
  }, [displayQuantity]);

  function handleQuantityInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    setInputValue(e.target.value);
  }

  function handleQuantityInputBlur() {
    let newQuantity = Number.parseInt(inputValue, 10);
    if (Number.isNaN(newQuantity)) {
      newQuantity = displayQuantity;
    }
    newQuantity = Math.max(0, newQuantity);

    if (newQuantity !== displayQuantity) {
      markRecalculating(productId);
      if (newQuantity > 0 && !activeLine) {
        markPendingAddIntent();
      } else if (newQuantity === 0) {
        clearPendingAddIntent();
      }
      setPendingDelta(newQuantity - serverQuantity);
      scheduleFlush();
    }
    setInputValue(String(newQuantity));
  }

  function handleQuantityInputKeyDown(
    e: React.KeyboardEvent<HTMLInputElement>,
  ) {
    if (e.key === "Enter") {
      // Blurring runs `handleQuantityInputBlur` on its own; calling it here as
      // well ran the whole commit twice off one keystroke. The same fix as in
      // `cart.tsx` — kept identical so the two steppers cannot drift.
      (e.target as HTMLInputElement).blur();
    } else if (e.key === "Escape") {
      setInputValue(String(displayQuantity));
      (e.target as HTMLInputElement).blur();
    }
  }

  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
      pendingAddIntentRef.current?.();
    };
  }, []);

  function handleIncrement() {
    markRecalculating(productId);
    if (displayQuantity === 0) {
      markPendingAddIntent();
    }
    setPendingDelta((d) => d + increment);
    scheduleFlush();
  }

  function handleDecrement() {
    markRecalculating(productId);
    if (displayQuantity <= increment) {
      clearPendingAddIntent();
    }
    setPendingDelta((d) =>
      Math.max(-(submittedQuantity ?? serverQuantity), d - increment),
    );
    scheduleFlush();
  }

  function handleRemove() {
    if (!activeLine || isOptimisticLine(activeLine)) {
      return;
    }
    markRecalculating(productId);
    clearPendingAddIntent();
    setRemoving(true);
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    setPendingDelta(0);
    const lineId = activeLine.id;
    submitCart(() => setCartLineQuantity(lineId, 0), 0);
  }

  const showTrashButton = Boolean(activeLine) && displayQuantity > 0;

  return (
    <div className="flex items-center gap-3">
      <VolumePricingInfo variant={variant} />
      {/* Hover doubles the frame and both dividers with an inset shadow
          rather than a wider border: growing the border eats into the content
          box and shoves the stepper 2px sideways, which reads as a flicker.
          A shadow paints over the same pixels, costs no layout, and fades. */}
      <div className="flex h-[45px] w-[180px] max-w-full items-center divide-x divide-(--color-line) rounded-(--btn-border-radius) border border-(--color-line) text-base transition-shadow duration-200 ease-out [&>*]:transition-shadow [&>*]:duration-200 [&>*]:ease-out hover:shadow-[inset_0_0_0_1px_var(--color-line)] hover:[&>*:not(:last-child)]:shadow-[inset_-1px_0_0_var(--color-line)]">
        <button
          type="button"
          aria-label={t("product.decreaseQuantity")}
          className="flex h-full shrink-0 items-center justify-center px-4 transition disabled:cursor-not-allowed disabled:text-body-subtle"
          disabled={displayQuantity <= 0 || removing}
          onClick={handleDecrement}
        >
          <MinusIcon className="size-4" aria-hidden="true" />
        </button>

        <input
          type="number"
          className="h-full min-w-0 grow basis-16 bg-transparent px-2 text-center text-base focus:outline-none disabled:cursor-not-allowed disabled:text-body-subtle"
          data-test="item-quantity"
          disabled={removing}
          value={inputValue}
          onChange={handleQuantityInputChange}
          onBlur={handleQuantityInputBlur}
          onKeyDown={handleQuantityInputKeyDown}
          min={0}
        />

        <button
          type="button"
          aria-label={t("product.increaseQuantity")}
          className="flex h-full shrink-0 items-center justify-center px-4 transition disabled:cursor-not-allowed disabled:text-body-subtle"
          disabled={isOutOfStock || removing}
          onClick={handleIncrement}
        >
          <PlusIcon className="size-4" aria-hidden="true" />
        </button>
      </div>
      {showTrashButton ? (
        /* The whole control is disabled while the removal is in flight, this
           button included. Taking a line out can drop the product under a
           volume tier, so the figures it leaves behind are not final until the
           answer comes back; a second press would ask to remove a line that is
           already going, and a `+` would quietly add back the one the buyer
           has just asked to be rid of. */
        <button
          type="button"
          aria-label={t("cart.removeFromCart")}
          className="flex h-4 w-4 items-center justify-center border-none transition hover:text-red-600 disabled:cursor-not-allowed disabled:text-body-subtle disabled:hover:text-body-subtle"
          disabled={removing}
          onClick={handleRemove}
        >
          <span className="sr-only">{t("cart.removeItem")}</span>
          <TrashIcon aria-hidden="true" className="h-4 w-4" />
        </button>
      ) : (
        <div className="w-4" />
      )}
    </div>
  );
}

// `overflow-hidden` belongs to the radius rather than to the layout. The panel
// is on `p-0` so the rows run its full width, and `odd:bg-line-subtle` paints
// the last of them square across the bottom corners whenever the count is odd
// — which it is for a variant with no price breaks at all, the commonest case
// of the three. A child's background is not clipped by its parent's
// `border-radius` on its own, and at the old 8px this was too small to see.
const VOLUME_PRICING_PANEL =
  "bg-white text-body shadow-lg rounded-2xl overflow-hidden p-0";
const VOLUME_PRICING_ICON =
  "cursor-pointer hover:scale-125 duration-300 text-body-subtle";

/**
 * The quantity rules and the price-break table behind the ⓘ beside a stepper.
 *
 * A tooltip opens on hover, and a touch screen has none, so on a phone or a
 * tablet the table could not be read at all. Rather than bend the tooltip into
 * opening on tap, each pointer gets the primitive built for it and CSS decides
 * which one is in the document's flow — no media-query hook, so the server and
 * the first client render agree.
 */
function VolumePricingInfo({ variant }: { variant: ProductVariantFragment }) {
  const { t } = useTranslation();
  const volumes = [
    {
      minimumQuantity: 1,
      price: variant.price,
    },
    ...variant.quantityPriceBreaks.nodes,
  ];
  const rule = variant.quantityRule;

  const details = (
    <>
      <div className="py-3 px-5 space-y-1">
        <div className="font-semibold">
          Min {rule.minimum} {rule.maximum ? `- Max ${rule.maximum}` : ""}
        </div>
        <div>Increments of {rule.increment}</div>
      </div>
      <ul className="space-y-1">
        {volumes.map((node, ind) => (
          <li
            key={ind}
            className="flex items-center gap-6 justify-between odd:bg-line-subtle py-2.5 px-5"
          >
            <span>{node.minimumQuantity}+</span>
            <div>
              <Money data={node.price} as="span" withoutTrailingZeros />
              <span className="ml-1">{node.price.currencyCode}/ea</span>
            </div>
          </li>
        ))}
      </ul>
    </>
  );

  return (
    <>
      <span className="inline-flex pointer-coarse:hidden">
        <Tooltip>
          <TooltipTrigger asChild>
            {/* A button rather than the bare icon. Radix opens a tooltip on
                focus as well as on hover, but an <svg> cannot take focus, so
                the table was unreachable by keyboard on a desktop. */}
            <button type="button" aria-label={t("product.volumePricing")}>
              <InfoIcon className={VOLUME_PRICING_ICON} />
            </button>
          </TooltipTrigger>
          <TooltipContent
            className={VOLUME_PRICING_PANEL}
            side="left"
            sideOffset={5}
            arrow={false}
          >
            {details}
          </TooltipContent>
        </Tooltip>
      </span>
      <span className="hidden pointer-coarse:inline-flex">
        <Popover.Root>
          <Popover.Trigger asChild>
            {/* Tapping this is the only way in on a touch screen, which has
                no hover for the tooltip branch to answer. */}
            <button type="button" aria-label={t("product.volumePricing")}>
              <InfoIcon className={VOLUME_PRICING_ICON} />
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              className={cn("z-1000 animate-slide-up", VOLUME_PRICING_PANEL)}
              side="left"
              align="center"
              sideOffset={5}
              collisionPadding={8}
            >
              {details}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </span>
    </>
  );
}
