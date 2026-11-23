import { CircleNotchIcon, TagIcon, XIcon } from "@phosphor-icons/react";
import { CartForm, type OptimisticCart } from "@shopify/hydrogen";
import { useTranslation } from "@weaverse/hydrogen/react-router";
import { useEffect, useState } from "react";
import { useFetcher } from "react-router";
import type { CartApiQueryFragment } from "storefront-api.generated";
import { Banner } from "~/components/banner";
import { Button } from "~/components/button";
import { usePrefixPathWithLocale } from "~/hooks/use-prefix-path-with-locale";
import { getCartDiscounts, getDiscountAmount } from "~/utils/cart-discounts";
import { Money } from "~/components/money";

/**
 * Promo code card shown under the order summary on the cart page. The drawer
 * keeps using the dialog in `cart-summary-actions.tsx`; only the page layout
 * gets the inline form the design calls for.
 */
export function CartDiscount({
  cart,
  canApply,
}: {
  cart: OptimisticCart<CartApiQueryFragment>;
  canApply: boolean;
}) {
  const { t } = useTranslation();
  const cartAction = usePrefixPathWithLocale("/cart");
  const discountCodes = cart?.discountCodes ?? [];
  const money = cart?.cost?.subtotalAmount;
  const { byCode } = getCartDiscounts(cart);
  const [code, setCode] = useState("");
  const [submittedCode, setSubmittedCode] = useState("");
  const [removingCode, setRemovingCode] = useState<string | null>(null);
  const applyFetcher = useFetcher({ key: "discount-code-apply" });
  const removeFetcher = useFetcher({ key: "discount-code-remove" });

  const appliedCodes = discountCodes.filter((discount) => discount.applicable);
  const isApplying = applyFetcher.state !== "idle";
  const isApplied = appliedCodes.some(
    (discount) => discount.code.toLowerCase() === code.trim().toLowerCase(),
  );
  // The verdict on the code just submitted, taken from the response to that
  // submission rather than from the `cart` prop: the prop only catches up once
  // the loader revalidates, which lands in a later commit whenever that request
  // is slow, long enough to paint the banner over a code that was applied.
  //
  // Matching by code rather than reading a boolean also covers the render
  // between `setSubmittedCode` and the fetcher leaving idle, where `data` still
  // holds the previous submission: that response does not mention this code, so
  // there is no verdict yet and nothing is shown.
  const verdict = applyFetcher.data?.cart?.discountCodes?.find(
    (discount: { code: string; applicable: boolean }) =>
      discount.code.toLowerCase() === submittedCode.toLowerCase(),
  );
  const rejected =
    !isApplying &&
    code.trim() === submittedCode &&
    verdict?.applicable === false;

  // Clear the field once the code shows up as an applied chip, so the input
  // never sits next to a chip repeating the same code.
  useEffect(() => {
    if (isApplied) {
      setCode("");
    }
  }, [isApplied]);

  if (!(canApply || appliedCodes.length)) {
    return null;
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const discountCode = code.trim();
    if (!discountCode) {
      return;
    }
    setSubmittedCode(discountCode);
    applyFetcher.submit(
      {
        [CartForm.INPUT_NAME]: JSON.stringify({
          action: CartForm.ACTIONS.DiscountCodesUpdate,
          inputs: {
            discountCodes: [
              ...appliedCodes.map((discount) => discount.code),
              discountCode,
            ],
          },
        }),
      },
      { method: "POST", action: cartAction },
    );
  }

  return (
    <div className="grid gap-4 rounded-2xl bg-white p-6">
      {/* `items-stretch` rather than a matching height: the input then takes
          whatever height the button has, instead of the two drifting apart
          whenever the button padding changes. */}
      {canApply && (
        <form onSubmit={handleSubmit} className="flex items-stretch gap-3">
          <label htmlFor="cart-discount-code" className="sr-only">
            {t("cart.promoCode")}
          </label>
          <input
            id="cart-discount-code"
            type="text"
            name="discountCode"
            value={code}
            placeholder={t("cart.promoCode")}
            onChange={(event) => setCode(event.target.value)}
            className="min-w-0 grow rounded-(--btn-border-radius) border border-(--color-line) px-3 text-base leading-none placeholder:text-body-subtle focus:outline-none"
          />
          <Button
            type="submit"
            variant="outline"
            className="shrink-0 [--spinner-duration:400ms]"
            loading={isApplying}
            disabled={isApplying}
          >
            {t("cart.apply")}
          </Button>
        </form>
      )}

      {rejected && <Banner variant="error">{t("cart.invalidDiscount")}</Banner>}

      {appliedCodes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {appliedCodes.map((discount) => {
            const remainingCodes = appliedCodes
              .map((applied) => applied.code)
              .filter((applied) => applied !== discount.code);
            const isRemoving =
              removeFetcher.state !== "idle" && removingCode === discount.code;
            const amount = getDiscountAmount(byCode, discount.code);

            return (
              <div
                key={discount.code}
                className="flex items-center gap-2 rounded bg-(--color-header-bg) px-2 py-1 text-body-subtle text-xs [&>form]:flex"
              >
                <TagIcon className="size-4" aria-hidden="true" />
                <span className="inline-flex items-center gap-1 leading-none">
                  <span>{discount.code}</span>
                  {amount !== null && money && (
                    <span className="inline-flex items-center">
                      (-
                      <Money
                        as="span"
                        withoutTrailingZeros
                        data={{ ...money, amount: String(amount) }}
                      />
                      )
                    </span>
                  )}
                </span>
                <CartForm
                  route={cartAction}
                  action={CartForm.ACTIONS.DiscountCodesUpdate}
                  inputs={{ discountCodes: remainingCodes }}
                  fetcherKey="discount-code-remove"
                >
                  <button
                    type="submit"
                    className="relative size-3.5 transition-colors hover:text-red-600"
                    aria-label={t("cart.removeDiscount", {
                      code: discount.code,
                    })}
                    onClick={() => setRemovingCode(discount.code)}
                  >
                    {isRemoving ? (
                      <CircleNotchIcon size={14} className="animate-spin" />
                    ) : (
                      <XIcon
                        className="size-3.5"
                        weight="regular"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </CartForm>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
