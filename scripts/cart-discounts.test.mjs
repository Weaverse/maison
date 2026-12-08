import assert from "node:assert/strict";
import test from "node:test";
import {
  getCartDiscounts,
  getDiscountAmount,
} from "../app/utils/cart-discounts.ts";

const money = (amount) => ({
  discountedAmount: { amount, currencyCode: "USD" },
});
const coded = (amount, code) => ({ ...money(amount), code });

test("order-level discounts are read from each line's share", () => {
  // SAVE10 is order-wide (10 off, split 6/4 across the lines); LINE5 is on
  // the first line only.
  const discounts = getCartDiscounts({
    lines: {
      nodes: [
        {
          discountAllocations: [coded("5.00", "LINE5")],
          allDiscountAllocations: [
            coded("5.00", "LINE5"),
            coded("6.00", "SAVE10"),
          ],
        },
        {
          discountAllocations: [],
          allDiscountAllocations: [coded("4.00", "SAVE10")],
        },
      ],
    },
  });
  assert.equal(discounts.lineLevel, 5);
  assert.equal(discounts.cartLevel, 10);
  assert.equal(discounts.total, 15);
  assert.equal(getDiscountAmount(discounts.byCode, "save10"), 10);
  assert.equal(getDiscountAmount(discounts.byCode, "LINE5"), 5);
});

test("a classic cart is still read from its own allocations", () => {
  const discounts = getCartDiscounts({
    discountAllocations: [coded("10.00", "SAVE10")],
    lines: { nodes: [{ discountAllocations: [money("5.00")] }] },
  });
  assert.equal(discounts.cartLevel, 10);
  assert.equal(discounts.lineLevel, 5);
  assert.equal(discounts.total, 15);
});

test("no discounts is all zeros", () => {
  const discounts = getCartDiscounts({ lines: { nodes: [] } });
  assert.deepEqual(
    [discounts.total, discounts.cartLevel, discounts.lineLevel],
    [0, 0, 0],
  );
  assert.equal(getCartDiscounts(null).total, 0);
});
