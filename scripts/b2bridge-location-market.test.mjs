import assert from "node:assert/strict";
import test from "node:test";
import { COMPANY_LOCATION_MARKET_QUERY } from "../app/graphql/company-location-market-query.account.ts";
import { CUSTOMER_LOCATIONS_QUERY } from "../app/graphql/customer-locations-query.account.ts";
import {
  COUNTRY_LOCALIZATION_QUERY,
  MARKET_QUERY,
} from "../app/graphql/queries.ts";
import { loadCartPricing } from "../app/utils/b2bridge/cart.server.ts";
import { classifyFailure } from "../app/utils/b2bridge/headless.ts";
import { hydrogenVariables } from "./test-support/hydrogen-storefront.mjs";

const LOCATION_ID = "gid://shopify/CompanyLocation/76081496286";
const GLOBAL_ID = "gid://shopify/Market/30704763102";

function contextForLocation(
  location,
  resolvedCountry = location.shippingAddress?.countryCode,
) {
  return {
    env: {
      HEADLESS_B2B_TOKEN: "test-token",
      PUBLIC_STORE_DOMAIN: "shop.myshopify.com",
      B2BRIDGE_DEV_CUSTOMER_ID: "999",
    },
    customerAccount: {
      isLoggedIn: async () => true,
      getBuyer: async () => ({ companyLocationId: LOCATION_ID }),
      graphql: async (document) => {
        if (document === CUSTOMER_LOCATIONS_QUERY) {
          // The location is one of the customer's, as the Customer Account
          // API lists it; one that is not theirs is never sent.
          return {
            data: {
              customer: {
                id: "gid://shopify/Customer/1",
                companyContacts: {
                  edges: [
                    {
                      node: {
                        company: {
                          locations: { edges: [{ node: { id: LOCATION_ID } }] },
                        },
                      },
                    },
                  ],
                },
              },
            },
          };
        }
        if (document === COMPANY_LOCATION_MARKET_QUERY) {
          return { data: { companyLocation: location } };
        }
        throw new Error("unexpected Customer Account query");
      },
    },
    storefront: {
      locale: { country: "CA" },
      graphql: async (document, options) => {
        assert.equal(document, COUNTRY_LOCALIZATION_QUERY);
        // What Hydrogen sends, after filling `$country` from the page's
        // locale (CA): the location's country has to survive that.
        const variables = hydrogenVariables(document, options.variables, {
          country: "CA",
          language: "EN",
        });
        assert.equal(
          variables.marketCountry,
          location.shippingAddress.countryCode,
        );
        return {
          data: { localization: { country: { isoCode: resolvedCountry } } },
        };
      },
    },
    cart: {
      get: async () => ({
        attributes: [],
        buyerIdentity: { customer: { id: "gid://shopify/Customer/1" } },
        lines: {
          nodes: [
            {
              id: "gid://shopify/CartLine/1",
              merchandise: { id: "gid://shopify/ProductVariant/2" },
              quantity: 10,
              attributes: [],
            },
          ],
        },
      }),
    },
  };
}

test("B2Bridge receives the selected Germany location's Global market, not the Canada page locale", async () => {
  const originalFetch = globalThis.fetch;
  let payload;
  globalThis.fetch = async (_url, options) => {
    payload = JSON.parse(options.body);
    return new Response(
      JSON.stringify({ success: false, code: "INTERNAL_ERROR" }),
      {
        status: 500,
      },
    );
  };
  try {
    await loadCartPricing(
      contextForLocation({
        id: LOCATION_ID,
        market: { id: GLOBAL_ID },
        shippingAddress: { countryCode: "DE" },
      }),
      "/cart",
    );
    assert.deepEqual(payload.market, { id: GLOBAL_ID, countryCode: "DE" });
    assert.equal(payload.companyLocationId, LOCATION_ID);
    assert.equal(payload.customerId, "1");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a Vietnam location uses Shopify's Canada backup country for pricing", async () => {
  const originalFetch = globalThis.fetch;
  let payload;
  globalThis.fetch = async (_url, options) => {
    payload = JSON.parse(options.body);
    return new Response(
      JSON.stringify({ success: false, code: "INTERNAL_ERROR" }),
      {
        status: 500,
      },
    );
  };
  try {
    await loadCartPricing(
      contextForLocation(
        {
          id: LOCATION_ID,
          market: { id: GLOBAL_ID },
          shippingAddress: { countryCode: "VN" },
        },
        "CA",
      ),
      "/cart",
    );
    assert.deepEqual(payload.market, { id: GLOBAL_ID, countryCode: "CA" });
    assert.equal(payload.companyLocationId, LOCATION_ID);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("an unresolved company location blocks B2Bridge pricing instead of using the page market", async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    throw new Error("B2Bridge must not be called");
  };
  try {
    const result = await loadCartPricing(
      contextForLocation({
        id: "gid://shopify/CompanyLocation/other",
        market: { id: GLOBAL_ID },
        shippingAddress: { countryCode: "DE" },
      }),
      "/cart",
    );
    assert.equal(result.status, "unavailable");
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("market prices and shop-currency order limits remain distinct", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        success: true,
        currency: "EUR",
        shopCurrency: "USD",
        lines: [
          {
            variantId: "gid://shopify/ProductVariant/2",
            productId: "gid://shopify/Product/3",
            quantity: 10,
            originalUnitPrice: 304.95,
            unitPrice: 274.45,
            lineTotal: 2744.5,
            hasRule: true,
            minimum: null,
            maximum: null,
            increment: 1,
          },
        ],
        subtotal: 2744.5,
        errors: [
          {
            scope: "PRICE_LIST",
            code: "BELOW_MINIMUM",
            limitBy: "AMOUNT",
            minimum: 3000,
            maximum: null,
            current: 2925,
            message: "Minimum is $3,000",
          },
        ],
        canCheckout: false,
      }),
      { status: 200 },
    );
  try {
    const result = await loadCartPricing(
      contextForLocation({
        id: LOCATION_ID,
        market: { id: GLOBAL_ID },
        shippingAddress: { countryCode: "DE" },
      }),
      "/cart",
    );
    assert.equal(result.status, "priced");
    assert.equal(result.currency, "EUR");
    assert.equal(result.shopCurrency, "USD");
    assert.equal(result.subtotal, 2744.5);
    assert.equal(result.errors[0].minimum, 3000);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a market price failure is a refused request, not an uncertain draft", () => {
  const failure = classifyFailure(422, {
    code: "MARKET_PRICE_UNAVAILABLE",
    details: { variantIds: ["2"] },
  });
  assert.equal(failure.action, "DROP_LINES");
});

test("the location's country survives Hydrogen's locale variables", () => {
  // MARKET_QUERY's `$country` is the page's (CA) whatever is passed: the
  // reason the location lookup needs a query of its own.
  assert.equal(
    hydrogenVariables(MARKET_QUERY, { country: "VN" }, { country: "CA" })
      .country,
    "CA",
  );
  assert.equal(
    hydrogenVariables(
      COUNTRY_LOCALIZATION_QUERY,
      { marketCountry: "VN" },
      { country: "CA" },
    ).marketCountry,
    "VN",
  );
});
