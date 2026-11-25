// The theme's `POST /api/cart` in front of Hydrogen's real cart handler,
// against a Storefront client that records every request and answers from
// fixtures. What reaches Shopify, in what order, is the thing under test.
import assert from "node:assert/strict";
import test from "node:test";
import {
  createShopifyRequestContext,
  defineShopifyI18n,
} from "@shopify/hydrogen";
import { createThemeCartHandlers, postThemeCart } from "../app/.server/cart.ts";
import { requestWithCartId } from "../app/utils/cart-ownership.ts";

const ORIGIN = "https://shop.example";
const CREATED = "gid://shopify/Cart/created-token";
const EXISTING = "gid://shopify/Cart/existing-token";

function hydrogenCart(id) {
  return {
    id,
    updatedAt: "2026-11-23T00:00:00Z",
    checkoutUrl: `https://shop.example/checkouts/${id}`,
    totalQuantity: 1,
    note: "",
    attributes: [],
    cost: {
      subtotalAmount: { amount: "10.0", currencyCode: "CAD" },
      totalAmount: { amount: "10.0", currencyCode: "CAD" },
      checkoutChargeAmount: { amount: "10.0", currencyCode: "CAD" },
    },
    lines: { nodes: [] },
    discountCodes: [],
  };
}

/**
 * A Storefront client that records each operation and answers from `replies`
 * by operation name. Unlisted operations answer as a successful mutation.
 */
function recordingStorefront(replies = {}) {
  const calls = [];
  const requestContext = createShopifyRequestContext({
    request: new Request(`${ORIGIN}/`),
    i18n: defineShopifyI18n({
      defaultLocale: { language: "EN", country: "CA" },
    }),
  });
  const storefront = {
    locale: { language: "EN", country: "CA", pathPrefix: "" },
    requestContext,
    async graphql(document, options = {}) {
      const name = String(document).match(/(?:mutation|query)\s+(\w+)/)?.[1];
      calls.push({ name, variables: options.variables ?? {} });
      const reply = replies[name];
      if (reply instanceof Error) {
        throw reply;
      }
      if (reply) {
        return { headers: new Headers(), ...reply(options.variables ?? {}) };
      }
      const cartId = options.variables?.cartId ?? CREATED;
      return {
        headers: new Headers(),
        data: {
          cartLinesAdd: {
            cart: hydrogenCart(cartId),
            userErrors: [],
            warnings: [],
          },
          cartCreate: {
            cart: hydrogenCart(cartId),
            userErrors: [],
            warnings: [],
          },
          cartBuyerIdentityUpdate: { cart: { id: cartId }, userErrors: [] },
        },
      };
    },
  };
  return { storefront, calls, requestContext };
}

function addRequest({ cookie } = {}) {
  return new Request(`${ORIGIN}/api/cart`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify({
      lines: [{ merchandiseId: "gid://shopify/ProductVariant/1", quantity: 1 }],
    }),
  });
}

const B2B_BUYER = {
  customerAccessToken: "token-A",
  companyLocationId: "gid://shopify/CompanyLocation/7",
};

async function post(request, { buyer, replies } = {}) {
  const { storefront, calls, requestContext } = recordingStorefront(replies);
  const handlers = createThemeCartHandlers({
    getBuyer: async () => buyer,
    setCompanyLocationId: () => {},
  });
  const result = await handlers.post({
    request,
    storefrontClient: storefront,
    requestContext,
  });
  return { result, calls };
}

test("a B2B buyer's first add creates the cart with the buyer on it", async () => {
  const { result, calls } = await post(addRequest(), { buyer: B2B_BUYER });

  assert.deepEqual(
    calls.map((call) => call.name),
    ["ThemeCartCreateForBuyer", "CartLinesAdd"],
  );
  // Created with the company location and token, before any line exists...
  assert.deepEqual(calls[0].variables.input.buyerIdentity, {
    companyLocationId: "gid://shopify/CompanyLocation/7",
    customerAccessToken: "token-A",
  });
  // ...and the lines go into that cart.
  assert.equal(calls[1].variables.cartId, CREATED);
  assert.equal(result.type, "json");
  assert.ok(
    new Headers(result.headers)
      .getSetCookie()
      .some((cookie) => cookie.startsWith("cart=created-token")),
  );
});

test("a cart Shopify refuses for the buyer is neither created nor filled", async () => {
  for (const refusal of [
    () => ({
      data: {
        cartCreate: {
          cart: null,
          userErrors: [
            {
              code: "INVALID",
              field: ["input", "buyerIdentity", "companyLocationId"],
              message: "Company location is not accessible.",
            },
          ],
        },
      },
    }),
    new Error("Storefront API timed out"),
  ]) {
    const { result, calls } = await post(addRequest(), {
      buyer: B2B_BUYER,
      replies: { ThemeCartCreateForBuyer: refusal },
    });
    assert.equal(result.type, "error");
    assert.equal(result.status, refusal instanceof Error ? 502 : 409);
    // Nothing else reached Shopify: no cart from Hydrogen, no lines.
    assert.deepEqual(
      calls.map((call) => call.name),
      ["ThemeCartCreateForBuyer"],
    );
    assert.equal(
      new Headers(result.headers).getSetCookie().length,
      0,
      "no cart cookie",
    );
  }
});

test("a guest's first add is Hydrogen's own cart", async () => {
  const { result, calls } = await post(addRequest(), { buyer: undefined });
  assert.deepEqual(
    calls.map((call) => call.name),
    ["CartCreate"],
  );
  assert.equal(result.type, "json");
});

test("an existing cart is moved to the buyer before it changes, or left alone", async () => {
  const cookie = "cart=existing-token";

  const moved = await post(addRequest({ cookie }), { buyer: B2B_BUYER });
  assert.deepEqual(
    moved.calls.map((call) => call.name),
    ["ThemeCartBuyerIdentity", "CartLinesAdd"],
  );
  assert.equal(moved.calls[1].variables.cartId, EXISTING);

  const refused = await post(addRequest({ cookie }), {
    buyer: B2B_BUYER,
    replies: {
      ThemeCartBuyerIdentity: () => ({
        data: {
          cartBuyerIdentityUpdate: {
            cart: null,
            userErrors: [
              {
                code: "INVALID",
                field: ["buyerIdentity", "countryCode"],
                message: "Country is not supported.",
              },
            ],
          },
        },
      }),
    },
  });
  assert.equal(refused.result.type, "error");
  assert.equal(refused.result.status, 409);
  assert.deepEqual(
    refused.calls.map((call) => call.name),
    ["ThemeCartBuyerIdentity"],
  );
});

test("a cart change from a URL follows the cart endpoint's rules", async () => {
  const customerAccount = {
    getBuyer: async () => B2B_BUYER,
    setCompanyLocationId: () => {},
  };
  const route = new Request(`${ORIGIN}/cart/add/1`, {
    headers: { Cookie: "cart=existing-token; theme=dark" },
  });
  const lines = [
    { merchandiseId: "gid://shopify/ProductVariant/1", quantity: 1 },
  ];

  // The route's cart: moved to the buyer, then changed.
  const existing = recordingStorefront();
  const added = await postThemeCart(
    { request: route, storefront: existing.storefront, customerAccount },
    { lines },
  );
  assert.deepEqual(
    existing.calls.map((call) => call.name),
    ["ThemeCartBuyerIdentity", "CartLinesAdd"],
  );
  assert.equal(existing.calls[1].variables.cartId, EXISTING);
  assert.equal(added.cart?.id, EXISTING);

  // A permalink's new cart: created with the buyer on it, whatever cart the
  // browser holds.
  const fresh = recordingStorefront();
  const created = await postThemeCart(
    {
      request: requestWithCartId(route, undefined),
      storefront: fresh.storefront,
      customerAccount,
    },
    { lines },
  );
  assert.deepEqual(
    fresh.calls.map((call) => call.name),
    ["ThemeCartCreateForBuyer", "CartLinesAdd"],
  );
  assert.equal(created.cart?.id, CREATED);
  assert.ok(
    created.headers
      .getSetCookie()
      .some((cookie) => cookie.startsWith("cart=created-token")),
  );
});
