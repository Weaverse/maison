import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { applyOverlays } from "../app/utils/b2bridge/apply.ts";
import {
  decodeEncodedVariant,
  getAdjacentAndFirstAvailableVariants,
  getProductOptions,
  mapSelectedProductOptionToObject,
} from "../app/utils/product-options.ts";
import { GOLDEN_SEEDS, makeProduct } from "./test-support/product-fixtures.mjs";

const golden = JSON.parse(
  readFileSync(
    new URL("./test-support/product-options.golden.json", import.meta.url),
    "utf8",
  ),
);
const clone = (value) => JSON.parse(JSON.stringify(value));

test("the port returns what classic hydrogen-react returned", () => {
  assert.equal(golden.source, "@shopify/hydrogen-react@2026.4.3");
  assert.equal(golden.products.length, GOLDEN_SEEDS.length);
  for (const expected of golden.products) {
    const product = makeProduct(expected.seed);
    assert.deepEqual(
      clone(getProductOptions(clone(product))),
      expected.productOptions,
      `getProductOptions, seed ${expected.seed}`,
    );
    assert.deepEqual(
      clone(getAdjacentAndFirstAvailableVariants(clone(product))),
      expected.adjacentAndFirstAvailable,
      `getAdjacentAndFirstAvailableVariants, seed ${expected.seed}`,
    );
    assert.deepEqual(
      decodeEncodedVariant(product.encodedVariantExistence),
      expected.decodedExistence,
      `decodeEncodedVariant, seed ${expected.seed}`,
    );
  }
});

test("the decoder reads Shopify's documented encoding", () => {
  assert.deepEqual(
    decodeEncodedVariant("v1_0:0:0,1:0-1,,1:0:0-1,1:1,,2:0:1,1:0,,"),
    [
      [0, 0, 0],
      [0, 1, 0],
      [0, 1, 1],
      [1, 0, 0],
      [1, 0, 1],
      [1, 1, 1],
      [2, 0, 1],
      [2, 1, 0],
    ],
  );
  assert.deepEqual(decodeEncodedVariant(""), []);
  assert.throws(() => decodeEncodedVariant("v2_0"), /Unsupported/);
  assert.deepEqual(
    mapSelectedProductOptionToObject([
      { name: "Color", value: "Red" },
      { name: "Size", value: "M" },
    ]),
    { Color: "Red", Size: "M" },
  );
});

// The product page's prices are the loader's: `applyOverlays` writes B2Bridge
// prices onto every variant object in the product, and the sections read the
// variant these helpers hand back. They must hand back those same objects.
test("variants come back as the loader's objects, B2Bridge prices included", () => {
  const product = makeProduct(7);
  const overlays = new Map();
  for (const option of product.options) {
    for (const value of option.optionValues) {
      const variant = value.firstSelectableVariant;
      if (variant) {
        overlays.set(variant.id.split("/").pop(), {
          price: { amount: "1.23", currencyCode: "XXX" },
          originalPrice: { amount: "9.99", currencyCode: "XXX" },
          quantityPriceBreaks: {
            nodes: [
              {
                minimumQuantity: 10,
                price: { amount: "1.00", currencyCode: "XXX" },
              },
            ],
          },
          quantityRule: { minimum: 5, increment: 5, maximum: 100 },
        });
      }
    }
  }
  assert.ok(applyOverlays(product, overlays) > 0);

  const loaded = getAdjacentAndFirstAvailableVariants(product);
  const fromLoader = new Set([
    ...product.adjacentVariants,
    product.selectedOrFirstAvailableVariant,
    ...product.options.flatMap((o) =>
      o.optionValues.map((v) => v.firstSelectableVariant),
    ),
  ]);
  assert.ok(loaded.length > 0);
  for (const variant of loaded) {
    assert.ok(fromLoader.has(variant), "same object the loader returned");
  }

  for (const option of getProductOptions(product)) {
    for (const value of option.optionValues) {
      if (value.variant && overlays.has(value.variant.id.split("/").pop())) {
        assert.ok(fromLoader.has(value.variant));
        // Currency stays Shopify's (`applyOverlays`), amounts are B2Bridge's.
        assert.equal(value.variant.price.amount, "1.23");
        assert.equal(value.variant.b2bOriginalPrice.amount, "9.99");
        assert.equal(value.variant.quantityRule.increment, 5);
        assert.equal(
          value.variant.quantityPriceBreaks.nodes[0].minimumQuantity,
          10,
        );
      }
    }
  }
});

test("a value on another product of a combined listing links to that product", () => {
  const product = {
    handle: "parent",
    encodedVariantExistence: "v1_0 1",
    encodedVariantAvailability: "v1_0 1",
    options: [
      {
        name: "Color",
        optionValues: [
          {
            name: "Red",
            firstSelectableVariant: {
              id: "gid://shopify/ProductVariant/1",
              product: { handle: "parent" },
              selectedOptions: [{ name: "Color", value: "Red" }],
            },
          },
          {
            name: "Blue",
            firstSelectableVariant: {
              id: "gid://shopify/ProductVariant/2",
              product: { handle: "child-blue" },
              selectedOptions: [{ name: "Color", value: "Blue" }],
            },
          },
        ],
      },
    ],
    selectedOrFirstAvailableVariant: {
      id: "gid://shopify/ProductVariant/1",
      product: { handle: "parent" },
      selectedOptions: [{ name: "Color", value: "Red" }],
    },
    adjacentVariants: [],
  };
  const [color] = getProductOptions(product);
  const [red, blue] = color.optionValues;
  assert.equal(red.selected, true);
  assert.equal(red.isDifferentProduct, false);
  assert.equal(blue.isDifferentProduct, true);
  assert.equal(blue.handle, "child-blue");
  assert.equal(blue.variantUriQuery, "Color=Blue");
});
