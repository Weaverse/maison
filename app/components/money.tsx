import { formatMoney, type MoneyV2 } from "@shopify/hydrogen";
import type {
  ComponentPropsWithoutRef,
  ElementType,
  JSX,
  ReactNode,
} from "react";
import { useSelectedLocale } from "~/hooks/use-locale";
import type { I18nLocale } from "~/types/locale";
import { intlLocale } from "~/utils/locale";

type MoneyData = Partial<MoneyV2>;

/**
 * Formats `money` the way `locale` writes prices: `$1,234.56` in en-CA,
 * `1.234.567 ₫` in vi-VN.
 *
 * Classic Hydrogen's `<Money>` formatted every price as en-US, since the
 * theme never set a `ShopifyProvider` locale; prices now follow the locale
 * they are shown in, as in Pilot.
 */
export function formatLocaleMoney(
  money: MoneyData,
  locale: Pick<I18nLocale, "language" | "country">,
) {
  return formatMoney(
    { amount: money.amount ?? "", currencyCode: money.currencyCode ?? "" },
    { locale: intlLocale(locale) },
  );
}

/**
 * Drop-in replacement for classic hydrogen-react's `useMoney()`, built on
 * Hydrogen's `formatMoney()` with the page's locale. Exposes the same fields
 * the theme reads (`localizedString`, `withoutTrailingZeros`,
 * `withoutTrailingZerosAndCurrency`, `currencySymbol`, `amount`, `parts`, ...).
 */
export function useMoney(money: MoneyData) {
  return formatLocaleMoney(money, useSelectedLocale());
}

type MoneyPropsBase<T extends ElementType> = {
  /** Element or component to render as the wrapper. Defaults to `div`. */
  as?: T;
  /** A Storefront / Customer Account API `MoneyV2`. */
  data: MoneyData;
  /** Remove the currency symbol from the output. */
  withoutCurrency?: boolean;
  /** Remove trailing zeros (`$10.00` → `$10`) from whole amounts. */
  withoutTrailingZeros?: boolean;
  /** A `UnitPriceMeasurement`; renders `{separator}{referenceUnit}` after the price. */
  measurement?: { referenceUnit?: string | null };
  /** Separator between the price and the measurement. Defaults to `/`. */
  measurementSeparator?: ReactNode;
};

export type MoneyProps<T extends ElementType = "div"> = MoneyPropsBase<T> &
  Omit<ComponentPropsWithoutRef<T>, keyof MoneyPropsBase<T>>;

/**
 * Drop-in replacement for classic hydrogen-react's `<Money>`: same props, same
 * wrapper element and same rendered text, in the page's locale.
 */
export function Money<T extends ElementType = "div">({
  data,
  as,
  withoutCurrency,
  withoutTrailingZeros,
  measurement,
  measurementSeparator = "/",
  ...passthroughProps
}: MoneyProps<T>): JSX.Element {
  if (!isMoney(data)) {
    throw new Error(
      `<Money/> needs a valid 'data' prop that has 'amount' and 'currencyCode'`,
    );
  }
  const money = useMoney(data);
  const Wrapper: ElementType = as ?? "div";
  let output = money.localizedString;
  if (withoutCurrency && withoutTrailingZeros) {
    output = money.withoutTrailingZerosAndCurrency;
  } else if (withoutCurrency) {
    output = money.amount;
  } else if (withoutTrailingZeros) {
    output = money.withoutTrailingZeros;
  }
  return (
    <Wrapper {...passthroughProps}>
      {output}
      {measurement?.referenceUnit && (
        <>
          {measurementSeparator}
          {measurement.referenceUnit}
        </>
      )}
    </Wrapper>
  );
}

function isMoney(money: MoneyData): money is MoneyV2 {
  return (
    typeof money.amount === "string" &&
    !!money.amount &&
    typeof money.currencyCode === "string" &&
    !!money.currencyCode
  );
}
