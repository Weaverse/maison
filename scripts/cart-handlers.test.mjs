// The theme's `POST /api/cart` in front of Hydrogen's real cart handler,
// against a Storefront client that records every request and answers from
// fixtures. What reaches Shopify, in what order, is the thing under test.
import assert from "node:assert/strict";
import test from "node:test";
import {
  createShopifyRequestContext,
  defineShopifyI18n,
} from "@shopify/hydrogen";
import {
  applyDiscountFromUrl,
  checkoutFromPermalink,
  createThemeCartHandlers,
  postThemeCart,
} from "../app/.server/cart.ts";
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
          cartDiscountCodesUpdate: {
            cart: hydrogenCart(cartId),
            userErrors: [],
            warnings: [],
          },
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

const signedInB2B = {
  getBuyer: async () => B2B_BUYER,
  setCompanyLocationId: () => {},
};
const LINES = [
  { merchandiseId: "gid://shopify/ProductVariant/1", quantity: 2 },
];
const refuse = (field, message) => () => ({
  data: {
    [field]: {
      cart: null,
      userErrors: [{ code: "INVALID", field: ["input"], message }],
    },
  },
});

async function rejects(promise) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Response) {
      return error;
    }
    throw error;
  }
  assert.fail("expected the flow to answer with an error response");
}

test("a permalink creates its cart with the code and buyer, then goes to checkout", async () => {
  const { storefront, calls } = recordingStorefront();
  const response = await checkoutFromPermalink(
    {
      request: new Request(`${ORIGIN}/cart/1:2?discount=SPRING`, {
        headers: { Cookie: "cart=existing-token" },
      }),
      storefront,
      customerAccount: signedInB2B,
    },
    { lines: LINES, discount: "SPRING" },
  );
  assert.deepEqual(
    calls.map((call) => call.name),
    ["ThemeCartCreateForBuyer", "ThemeCartBuyerIdentity", "CartLinesAdd"],
  );
  // The code is on the cart from the moment it exists, with the buyer.
  assert.deepEqual(calls[0].variables.input.discountCodes, ["SPRING"]);
  assert.equal(
    calls[0].variables.input.buyerIdentity.companyLocationId,
    "gid://shopify/CompanyLocation/7",
  );
  // A new cart, not the one the browser held.
  assert.equal(calls[2].variables.cartId, CREATED);
  assert.equal(response.status, 302);
  assert.match(response.headers.get("Location"), /checkouts/);
  assert.ok(
    response.headers
      .getSetCookie()
      .some((cookie) => cookie.startsWith("cart=created-token")),
  );
});

test("a permalink for a buyer B2Bridge charges stops at the cart, not Shopify checkout", async () => {
  const { storefront, calls } = recordingStorefront();
  const response = await checkoutFromPermalink(
    {
      request: new Request(`${ORIGIN}/vi-vn/cart/1:2`),
      storefront,
      customerAccount: signedInB2B,
    },
    { lines: LINES, discount: null, cartPath: "/vi-vn/cart" },
  );
  // The same cart as for anyone else: created for the buyer, lines added.
  assert.deepEqual(
    calls.map((call) => call.name),
    ["ThemeCartCreateForBuyer", "ThemeCartBuyerIdentity", "CartLinesAdd"],
  );
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("Location"), "/vi-vn/cart");
  assert.ok(
    response.headers
      .getSetCookie()
      .some((cookie) => cookie.startsWith("cart=created-token")),
  );
});

test("a B2Bridge buyer's permalink adds to the cart they have, keeping it", async () => {
  const { storefront, calls } = recordingStorefront();
  const response = await checkoutFromPermalink(
    {
      request: new Request(`${ORIGIN}/cart/1:2?discount=SPRING`, {
        headers: { Cookie: "cart=existing-token" },
      }),
      storefront,
      customerAccount: signedInB2B,
    },
    { lines: LINES, discount: "SPRING", cartPath: "/cart" },
  );
  const names = calls.map((call) => call.name);
  // No new cart: the one holding unsettled invoice records stays the buyer's.
  assert.ok(!names.includes("ThemeCartCreateForBuyer"), names.join());
  const changes = calls.filter((call) => call.variables.cartId);
  assert.ok(changes.length > 0);
  for (const call of changes) {
    assert.equal(call.variables.cartId, EXISTING, call.name);
  }
  // The code first, the lines last: the one step that is not the same change
  // every time comes when nothing after it can fail.
  assert.ok(
    names.indexOf("CartDiscountCodesUpdate") >= 0 &&
      names.indexOf("CartDiscountCodesUpdate") < names.indexOf("CartLinesAdd"),
    names.join(),
  );
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("Location"), "/cart");
  assert.ok(
    !response.headers
      .getSetCookie()
      .some((cookie) => cookie.startsWith("cart=created-token")),
  );
});

test("a B2Bridge buyer's failed permalink never invites adding its lines twice", async () => {
  const request = () =>
    new Request(`${ORIGIN}/cart/1:2?discount=SPRING`, {
      headers: { Cookie: "cart=existing-token" },
    });
  // The code refused: the lines are never sent, so opening the link again
  // cannot add them twice.
  {
    const { storefront, calls } = recordingStorefront({
      CartDiscountCodesUpdate: refuse("cartDiscountCodesUpdate", "Bad code"),
    });
    const response = await rejects(
      checkoutFromPermalink(
        { request: request(), storefront, customerAccount: signedInB2B },
        { lines: LINES, discount: "SPRING", cartPath: "/cart" },
      ),
    );
    assert.equal(response.status, 410);
    assert.ok(!calls.some((call) => call.name === "CartLinesAdd"));
  }
  // Shopify not answering the code: 503, and still no lines.
  {
    const { storefront, calls } = recordingStorefront({
      CartDiscountCodesUpdate: new Error("Storefront API timed out"),
    });
    const response = await rejects(
      checkoutFromPermalink(
        { request: request(), storefront, customerAccount: signedInB2B },
        { lines: LINES, discount: "SPRING", cartPath: "/cart" },
      ),
    );
    assert.equal(response.status, 503);
    assert.ok(!calls.some((call) => call.name === "CartLinesAdd"));
  }
  // The lines unanswered: Shopify may have added them and lost the reply, so
  // the buyer is shown the cart rather than invited to open the link again
  // (which could add them twice).
  {
    const { storefront } = recordingStorefront({
      CartLinesAdd: new Error("Storefront API timed out"),
    });
    const response = await checkoutFromPermalink(
      { request: request(), storefront, customerAccount: signedInB2B },
      { lines: LINES, discount: "SPRING", cartPath: "/cart" },
    );
    assert.equal(response.status, 302);
    // The cart page says so rather than showing the cart as if nothing
    // happened.
    assert.equal(response.headers.get("Location"), "/cart?link=unconfirmed");
  }
  // The lines refused, last: 410, and they are not in the cart.
  {
    const { storefront } = recordingStorefront({
      CartLinesAdd: refuse("cartLinesAdd", "Sold out"),
    });
    const response = await rejects(
      checkoutFromPermalink(
        { request: request(), storefront, customerAccount: signedInB2B },
        { lines: LINES, discount: "SPRING", cartPath: "/cart" },
      ),
    );
    assert.equal(response.status, 410);
  }
});

test("a permalink whose code or lines Shopify refuses never reaches checkout", async () => {
  // The code refused: the cart is never created, so no lines either.
  const code = recordingStorefront({
    ThemeCartCreateForBuyer: refuse("cartCreate", "Discount code is invalid."),
  });
  const codeRefused = await rejects(
    checkoutFromPermalink(
      {
        request: new Request(`${ORIGIN}/cart/1:2?discount=NOPE`),
        storefront: code.storefront,
        customerAccount: signedInB2B,
      },
      { lines: LINES, discount: "NOPE" },
    ),
  );
  assert.equal(codeRefused.status, 410);
  assert.equal(codeRefused.headers.get("Location"), null);
  assert.deepEqual(
    code.calls.map((call) => call.name),
    ["ThemeCartCreateForBuyer"],
  );

  // The lines refused: no checkout, and no cookie for the half-built cart.
  const lines = recordingStorefront({
    CartLinesAdd: refuse("cartLinesAdd", "Variant is unavailable."),
  });
  const linesRefused = await rejects(
    checkoutFromPermalink(
      {
        request: new Request(`${ORIGIN}/cart/1:2`),
        storefront: lines.storefront,
        customerAccount: signedInB2B,
      },
      { lines: LINES, discount: null },
    ),
  );
  assert.equal(linesRefused.status, 410);
  assert.equal(linesRefused.headers.get("Location"), null);
  assert.equal(linesRefused.headers.getSetCookie().length, 0);

  // Shopify not answering is a retry, not an expired link.
  const down = recordingStorefront({
    ThemeCartCreateForBuyer: new Error("Storefront API timed out"),
  });
  const unanswered = await rejects(
    checkoutFromPermalink(
      {
        request: new Request(`${ORIGIN}/cart/1:2`),
        storefront: down.storefront,
        customerAccount: signedInB2B,
      },
      { lines: LINES, discount: null },
    ),
  );
  assert.equal(unanswered.status, 503);
});

test("a discount link refused by Shopify is not answered as applied", async () => {
  // An existing cart that cannot be moved to the buyer keeps its codes.
  const moved = recordingStorefront({
    ThemeCartBuyerIdentity: () => ({
      data: {
        cartBuyerIdentityUpdate: {
          cart: null,
          userErrors: [
            {
              code: "INVALID",
              field: ["buyerIdentity", "companyLocationId"],
              message: "Company location is not accessible.",
            },
          ],
        },
      },
    }),
  });
  const withCart = await rejects(
    applyDiscountFromUrl(
      {
        request: new Request(`${ORIGIN}/discount/SPRING`, {
          headers: { Cookie: "cart=existing-token" },
        }),
        storefront: moved.storefront,
        customerAccount: signedInB2B,
        cart: { getCartId: () => EXISTING },
      },
      { code: "SPRING", location: "/products" },
    ),
  );
  assert.equal(withCart.status, 410);
  assert.equal(withCart.headers.get("Location"), null);
  assert.deepEqual(
    moved.calls.map((call) => call.name),
    ["ThemeCartBuyerIdentity"],
  );

  // No cart: the cart the code would be created on is refused.
  const none = recordingStorefront({
    ThemeCartCreateForBuyer: refuse("cartCreate", "Discount code is invalid."),
  });
  const withoutCart = await rejects(
    applyDiscountFromUrl(
      {
        request: new Request(`${ORIGIN}/discount/NOPE`),
        storefront: none.storefront,
        customerAccount: signedInB2B,
        cart: { getCartId: () => undefined },
      },
      { code: "NOPE", location: "/" },
    ),
  );
  assert.equal(withoutCart.status, 410);
  assert.equal(withoutCart.headers.getSetCookie().length, 0);
});

test("an applied discount link goes on to its page", async () => {
  const { storefront, calls } = recordingStorefront({
    CartDiscountCodesUpdate: () => ({
      data: {
        cartDiscountCodesUpdate: {
          cart: hydrogenCart(EXISTING),
          userErrors: [],
          warnings: [],
        },
      },
    }),
  });
  const response = await applyDiscountFromUrl(
    {
      request: new Request(`${ORIGIN}/discount/SPRING`, {
        headers: { Cookie: "cart=existing-token" },
      }),
      storefront,
      customerAccount: signedInB2B,
      cart: { getCartId: () => EXISTING },
    },
    { code: "SPRING", location: "/products?sort=new" },
  );
  assert.deepEqual(
    calls.map((call) => call.name),
    ["ThemeCartBuyerIdentity", "CartDiscountCodesUpdate"],
  );
  assert.deepEqual(calls[1].variables.discountCodes, ["SPRING"]);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/products?sort=new");
});

test("the buyer-identity form never redirects off the store", async () => {
  // Reproduced on PR #28: a tab, LF or CR after the first slash passed the old
  // check, and the URL parser drops it, so Location became the other host.
  for (const [redirectTo, expected] of [
    ["/\t/attacker.example", null],
    ["/\n/attacker.example", null],
    ["/\r/attacker.example", null],
    ["//attacker.example", null],
    ["/\\attacker.example", null],
    ["/a/..//attacker.example", null],
    ["/.//attacker.example", null],
    ["/a/%2e%2e//attacker.example", null],
    ["/products/a?x=1", "/products/a?x=1"],
  ]) {
    const body = new FormData();
    body.set("countryCode", "CA");
    body.set("redirectTo", redirectTo);
    const { storefront, requestContext } = recordingStorefront();
    const handlers = createThemeCartHandlers({
      getBuyer: async () => undefined,
      setCompanyLocationId: () => undefined,
    });
    const result = await handlers.buyerIdentity({
      request: new Request(`${ORIGIN}/api/cart/buyer-identity`, {
        method: "POST",
        body,
      }),
      storefrontClient: storefront,
      requestContext,
    });
    assert.equal(result?.type, "redirect", JSON.stringify(redirectTo));
    if (expected) {
      assert.equal(result.location, expected, JSON.stringify(redirectTo));
    } else {
      // The cart page fallback, whatever the locale makes it.
      assert.doesNotMatch(
        result.location,
        /attacker/,
        JSON.stringify(redirectTo),
      );
    }
    assert.equal(
      new URL(result.location, ORIGIN).origin,
      new URL(ORIGIN).origin,
      JSON.stringify(redirectTo),
    );
  }
});
