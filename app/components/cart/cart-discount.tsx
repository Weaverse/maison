import { CircleNotchIcon, TagIcon, XIcon } from "@phosphor-icons/react";
import { useTranslation } from "@weaverse/hydrogen/react-router";
import { useEffect, useState } from "react";
import { Banner } from "~/components/banner";
import { Button } from "~/components/button";
import {
  type CartData,
  useCart,
  useCartForm,
} from "~/components/cart/cart-store";
import { Money } from "~/components/money";
import { getCartDiscounts, getDiscountAmount } from "~/utils/cart-discounts";

/**
 * Promo code card shown under the order summary on the cart page. The drawer
 * keeps using the dialog in `cart-summary-actions.tsx`; only the page layout
 * gets the inline form the design calls for.
 */
export function CartDiscount({
  cart,
  canApply,
}: {
  cart: CartData;
  canApply: boolean;
}) {
  const { t } = useTranslation();
  const { formProps, register } = useCartForm();
  const discountCodes = cart?.discountCodes ?? [];
  const money = cart?.cost?.subtotalAmount;
  const { byCode } = getCartDiscounts(cart);
  const [code, setCode] = useState("");
  const [submittedCode, setSubmittedCode] = useState("");

  const appliedCodes = discountCodes.filter((discount) => discount.applicable);
  const isApplying = useCart((state) =>
    submittedCode ? state.pending.discountCodes.has(submittedCode) : false,
  );
  const submittedErrors = useCart((state) =>
    submittedCode ? state.errors.discountCodes.get(submittedCode) : undefined,
  );
  const isApplied = appliedCodes.some(
    (discount) => discount.code.toLowerCase() === code.trim().toLowerCase(),
  );
  // The verdict on the code just submitted, once Shopify has answered for it:
  // the store adds the code at once and then marks it applicable or not, or
  // reports an error scoped to it.
  const verdict = discountCodes.find(
    (discount) => discount.code.toLowerCase() === submittedCode.toLowerCase(),
  );
  const rejected =
    Boolean(submittedCode) &&
    !isApplying &&
    code.trim() === submittedCode &&
    (verdict?.applicable === false ||
      Boolean(submittedErrors?.userErrors.length));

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

  return (
    <div className="grid gap-4 rounded-2xl bg-white p-6">
      {/* `items-stretch` rather than a matching height: the input then takes
          whatever height the button has, instead of the two drifting apart
          whenever the button padding changes. */}
      {canApply && (
        <form
          className="flex items-stretch gap-3"
          {...formProps({
            beforeSubmit: (event) => {
              const discountCode = code.trim();
              // An empty code, or one already on the cart, does nothing.
              if (
                !discountCode ||
                discountCodes.some(
                  (discount) =>
                    discount.code.toLowerCase() === discountCode.toLowerCase(),
                )
              ) {
                event.preventDefault();
                return;
              }
              setSubmittedCode(discountCode);
            },
          })}
        >
          <label htmlFor="cart-discount-code" className="sr-only">
            {t("cart.promoCode")}
          </label>
          <input
            id="cart-discount-code"
            type="text"
            {...register("discountCode", { value: code })}
            placeholder={t("cart.promoCode")}
            onChange={(event) => setCode(event.target.value)}
            className="min-w-0 grow rounded-(--btn-border-radius) border border-(--color-line) px-3 text-base leading-none placeholder:text-body-subtle focus:outline-none"
          />
          <Button
            // The register gives no `type`, assuming a plain <button>, which
            // submits; the theme's Button defaults to `type="button"`.
            type="submit"
            {...register("discount-apply")}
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
                <DiscountRemoveButton code={discount.code} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function DiscountRemoveButton({ code }: { code: string }) {
  const { t } = useTranslation();
  const { formProps, register } = useCartForm();
  const isRemoving = useCart((state) => state.pending.discountCodes.has(code));
  return (
    <form {...formProps()}>
      <input type="hidden" {...register("discountCode", { value: code })} />
      <button
        className="relative size-3.5 transition-colors hover:text-red-600"
        aria-label={t("cart.removeDiscount", { code })}
        {...register("discount-remove")}
      >
        {isRemoving ? (
          <CircleNotchIcon size={14} className="animate-spin" />
        ) : (
          <XIcon className="size-3.5" weight="regular" aria-hidden="true" />
        )}
      </button>
    </form>
  );
}
