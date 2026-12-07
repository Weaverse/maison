import { normId } from "./headless";
import type { CartPricing, VariantOverlay } from "./types";

/**
 * Puts the product page's B2Bridge prices in the buyer's market currency.
 *
 * The Price List API (behind `resolveB2BridgeOverlays`) prices in the shop
 * currency, while the page, the cart and the B2Bridge invoice are in the
 * market's (headless API v1.1). B2Bridge's own conversion, section 7 of its
 * headless doc: apply the price list in the shop currency, then convert each
 * B2B price with the ratio of the variant's market price to its shop price,
 * rounded to the market currency's decimals. That holds for every rule type,
 * fixed amounts included.
 *
 * So, per variant: the list price is `cart-pricing`'s `originalUnitPrice`
 * (Shopify's market price, for the location), and the price and each
 * quantity break are the Price List API's shop-currency amounts times that
 * variant's ratio. Only `originalUnitPrice` is read from `cart-pricing`: its
 * request holds every variant at quantity 1, which B2Bridge prices as one
 * cart, so a rule on the price list's total quantity or amount could
 * discount its `unitPrice` though the buyer is looking at one item. The
 * list price does not depend on the other lines. What the buyer is charged
 * is the cart's own `cart-pricing` answer.
 *
 * `null` when the response does not price every overlaid variant: the caller
 * shows the price as unavailable rather than a mix of currencies.
 */
export function localizeOverlays(
  overlays: Map<string, VariantOverlay>,
  priced: CartPricing,
): Map<string, VariantOverlay> | null {
  const currency = priced.currency;
  const lines = new Map(
    priced.lines.map((line) => [normId(line.variantId), line]),
  );
  const localized = new Map<string, VariantOverlay>();

  for (const [variantId, overlay] of overlays) {
    const line = lines.get(variantId);
    const shopOriginal = Number(overlay.originalPrice.amount);
    if (!line || !(shopOriginal > 0) || !(line.originalUnitPrice >= 0)) {
      return null;
    }
    const ratio = line.originalUnitPrice / shopOriginal;
    const money = (amount: number) => ({
      amount: String(roundToCurrency(amount, currency)),
      currencyCode: currency,
    });
    localized.set(variantId, {
      ...overlay,
      price: money(Number(overlay.price.amount) * ratio),
      originalPrice: money(line.originalUnitPrice),
      quantityPriceBreaks: {
        nodes: overlay.quantityPriceBreaks.nodes.map((tier) => ({
          minimumQuantity: tier.minimumQuantity,
          price: money(Number(tier.price.amount) * ratio),
        })),
      },
    });
  }
  return localized;
}

/** Rounds to the currency's minor unit: 2 for EUR, 0 for VND or JPY. */
export function roundToCurrency(amount: number, currency: string): number {
  const digits = new Intl.NumberFormat("en", {
    style: "currency",
    currency,
  }).resolvedOptions().maximumFractionDigits;
  const scale = 10 ** (digits ?? 2);
  return Math.round((amount + Number.EPSILON) * scale) / scale;
}

/**
 * The product page's prices for a B2B buyer no price list rule applies to.
 *
 * The cart still asks `cart-pricing`, which answers in the market of the
 * buyer's company location; the page would otherwise show Shopify's price in
 * the page's market, and the two currencies would sit side by side (US$390 on
 * the page, CA$470 in the cart). Each variant gets B2Bridge's own price, with
 * no quantity breaks or rule to show.
 *
 * `null` when a variant is missing from the answer.
 */
export function listPriceOverlays(
  variantIds: string[],
  priced: CartPricing,
): Map<string, VariantOverlay> | null {
  const lines = new Map(
    priced.lines.map((line) => [normId(line.variantId), line]),
  );
  const overlays = new Map<string, VariantOverlay>();
  for (const variantId of variantIds) {
    const line = lines.get(variantId);
    if (!line) {
      return null;
    }
    const money = (amount: number) => ({
      amount: String(roundToCurrency(amount, priced.currency)),
      currencyCode: priced.currency,
    });
    overlays.set(variantId, {
      price: money(line.unitPrice),
      originalPrice: money(line.originalUnitPrice),
      quantityPriceBreaks: { nodes: [] },
    });
  }
  return overlays;
}
