import assert from "node:assert/strict";
import test from "node:test";
import {
  listPriceOverlays,
  localizeOverlays,
  roundToCurrency,
} from "../app/utils/b2bridge/product-market-prices.ts";

/** A Price List API overlay, in the shop currency (USD). */
function overlay({ price, original, tiers = [] }) {
  const usd = (amount) => ({ amount: String(amount), currencyCode: "USD" });
  return {
    price: usd(price),
    originalPrice: usd(original),
    quantityPriceBreaks: {
      nodes: tiers.map(([minimumQuantity, amount]) => ({
        minimumQuantity,
        price: usd(amount),
      })),
    },
    quantityRule: { minimum: 1, maximum: null, increment: 1 },
  };
}

function priced(currency, lines) {
  return {
    success: true,
    currency,
    shopCurrency: "USD",
    lines: lines.map(([id, originalUnitPrice, unitPrice]) => ({
      variantId: `gid://shopify/ProductVariant/${id}`,
      productId: "gid://shopify/Product/1",
      quantity: 1,
      originalUnitPrice,
      unitPrice,
      lineTotal: unitPrice,
      hasRule: true,
      minimum: null,
      maximum: null,
      increment: 1,
    })),
    subtotal: 0,
    errors: [],
    canCheckout: true,
  };
}

test("prices come from cart-pricing, in its currency", () => {
  // Measured Dec 3: $325 in the shop is ₫8,659,000 in Vietnam; 10% off from 10.
  const overlays = new Map([
    [
      "7",
      overlay({
        price: 325,
        original: 325,
        tiers: [
          [10, 292.5],
          [20, 260],
        ],
      }),
    ],
  ]);
  const result = localizeOverlays(
    overlays,
    priced("VND", [["7", 8659000, 8659000]]),
  );
  const v = result.get("7");
  assert.deepEqual(v.price, { amount: "8659000", currencyCode: "VND" });
  assert.deepEqual(v.originalPrice, { amount: "8659000", currencyCode: "VND" });
  // Each break times the variant's ratio, rounded to whole dong: what
  // B2Bridge charged (₫7,793,100 at 10 on Dec 3).
  assert.deepEqual(
    v.quantityPriceBreaks.nodes.map((n) => [n.minimumQuantity, n.price.amount]),
    [
      [10, "7793100"],
      [20, "6927200"],
    ],
  );
  assert.ok(
    v.quantityPriceBreaks.nodes.every((n) => n.price.currencyCode === "VND"),
  );
  assert.deepEqual(v.quantityRule, { minimum: 1, maximum: null, increment: 1 });
});

test("a fixed-amount break converts at the same ratio, as B2Bridge does", () => {
  // $50 off $325 in the shop; the market price is €304.95.
  const overlays = new Map([
    ["7", overlay({ price: 325, original: 325, tiers: [[10, 275]] })],
  ]);
  const v = localizeOverlays(
    overlays,
    priced("EUR", [["7", 304.95, 304.95]]),
  ).get("7");
  assert.equal(v.quantityPriceBreaks.nodes[0].price.amount, "258.03");
});

test("the shown price is the variant's own, not the multi-variant request's", () => {
  // Every variant at quantity 1 in one request is one cart to B2Bridge; a
  // rule on the price list's total quantity can discount it. The page shows
  // the variant's own price (here a price list above the list price).
  const overlays = new Map([["7", overlay({ price: 340, original: 325 })]]);
  const v = localizeOverlays(overlays, priced("EUR", [["7", 304.95, 250]])).get(
    "7",
  );
  assert.equal(v.price.amount, "319.02");
  assert.equal(v.originalPrice.amount, "304.95");
});

test("a variant cart-pricing did not price makes the whole page unavailable", () => {
  const overlays = new Map([
    ["7", overlay({ price: 325, original: 325 })],
    ["8", overlay({ price: 325, original: 325 })],
  ]);
  assert.equal(
    localizeOverlays(overlays, priced("EUR", [["7", 304.95, 304.95]])),
    null,
  );
  // No shop price to measure the ratio against.
  assert.equal(
    localizeOverlays(
      new Map([["7", overlay({ price: 0, original: 0 })]]),
      priced("EUR", [["7", 0, 0]]),
    ),
    null,
  );
});

test("rounding follows the currency's minor unit", () => {
  assert.equal(roundToCurrency(7793100.4, "VND"), 7793100);
  assert.equal(roundToCurrency(274.455, "EUR"), 274.46);
  assert.equal(roundToCurrency(1.005, "USD"), 1.01);
});

test("a variant no rule covers gets B2Bridge's price, in the cart's currency", () => {
  // Dec 6: Vietnam out of every rule; B2Bridge answered CAD for the buyer's
  // location while the page's own market was USD. The page has to show CAD.
  const result = listPriceOverlays(
    ["8", "9"],
    priced("CAD", [
      ["8", 564, 564],
      ["9", 564, 564],
    ]),
  );
  assert.deepEqual(result.get("8").price, {
    amount: "564",
    currencyCode: "CAD",
  });
  assert.deepEqual(result.get("8").originalPrice, {
    amount: "564",
    currencyCode: "CAD",
  });
  assert.deepEqual(result.get("8").quantityPriceBreaks.nodes, []);
  assert.equal(result.get("8").quantityRule, undefined);
});

test("list prices are unavailable when a variant is not answered", () => {
  assert.equal(
    listPriceOverlays(["8", "9"], priced("CAD", [["8", 564, 564]])),
    null,
  );
});
