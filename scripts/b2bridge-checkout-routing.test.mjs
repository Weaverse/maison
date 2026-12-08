import assert from "node:assert/strict";
import test from "node:test";
import {
  b2bridgeOwnsCheckout,
  checkoutRouting,
  shopifyCheckoutPath,
} from "../app/utils/b2bridge/checkout-routing.ts";

const CONFIGURED = {
  HEADLESS_B2B_TOKEN: "token",
  PUBLIC_STORE_DOMAIN: "shop.myshopify.com",
};

test("B2Bridge takes the order of a signed-in or unidentified buyer", () => {
  assert.equal(b2bridgeOwnsCheckout(CONFIGURED, "customer-sub"), true);
  // Fail closed: an identity the storefront could not establish is not a
  // guest, so it never gets Shopify's checkout.
  assert.equal(b2bridgeOwnsCheckout(CONFIGURED, undefined), true);
  // A guest checks out through Shopify, as B2Bridge prices nothing for them.
  assert.equal(b2bridgeOwnsCheckout(CONFIGURED, null), false);
});

test("without B2Bridge's headless API, Shopify checks everyone out", () => {
  for (const env of [
    {},
    { PUBLIC_STORE_DOMAIN: "shop.myshopify.com" },
    { HEADLESS_B2B_TOKEN: "token" },
  ]) {
    assert.equal(b2bridgeOwnsCheckout(env, "customer-sub"), false);
    assert.equal(b2bridgeOwnsCheckout(env, undefined), false);
  }
});

test("every storefront path into Shopify's checkout is recognised", () => {
  assert.equal(shopifyCheckoutPath("/checkout"), "checkout");
  assert.equal(shopifyCheckoutPath("/checkout/"), "checkout");
  assert.equal(shopifyCheckoutPath("/cart/123:1"), "cart-permalink");
  assert.equal(shopifyCheckoutPath("/cart/123:1,456:20"), "cart-permalink");
  assert.equal(shopifyCheckoutPath("/buy/sku-1:2"), "buy");
  assert.equal(shopifyCheckoutPath("/buy/~abc_1:1,sku.2:3"), "buy");
  for (const other of [
    "/cart",
    "/cart/add/123",
    "/checkouts/abc",
    "/api/b2b-checkout",
    "/products/checkout",
    "/buy/sku:0",
  ]) {
    assert.equal(shopifyCheckoutPath(other), null, other);
  }
});

test("a buyer B2Bridge charges never reaches Shopify's checkout", () => {
  const route = (path, b2bridgeCheckout) => {
    const url = new URL(path, "https://shop.example");
    return checkoutRouting({
      pathname: url.pathname,
      searchParams: url.searchParams,
      b2bridgeCheckout,
    });
  };
  // B2Bridge buyer: to the cart, or the theme's permalink (which stops at
  // the cart) — never Hydrogen's checkout handlers.
  assert.equal(route("/checkout", true), "cart");
  assert.equal(route("/buy/sku:1", true), "cart");
  assert.equal(route("/cart/1:2", true), "theme-permalink");
  assert.equal(route("/cart/1:2?payment=shop_pay", true), "theme-permalink");
  // Guest: as before.
  assert.equal(route("/checkout", false), "shopify");
  assert.equal(route("/buy/sku:1", false), "shopify");
  assert.equal(route("/cart/1:2", false), "theme-permalink");
  assert.equal(route("/cart/1:2?payment=shop_pay", false), "shopify");
  // Everything else is untouched.
  assert.equal(route("/cart", true), "shopify");
  assert.equal(route("/api/cart", true), "shopify");
});
