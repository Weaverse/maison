import assert from "node:assert/strict";
import test from "node:test";
import {
  companyLocationIds,
  effectiveCompanyLocationId,
} from "../app/utils/b2bridge/buyer.ts";
import { COMPANY_LOCATION_MARKET_QUERY } from "../app/graphql/company-location-market-query.account.ts";
import {
  COUNTRY_LOCALIZATION_QUERY,
  MARKET_QUERY,
} from "../app/graphql/queries.ts";
import { hydrogenVariables } from "./test-support/hydrogen-storefront.mjs";
import { loadCartPricing } from "../app/utils/b2bridge/cart.server.ts";
import { cartPricingIdentity } from "../app/utils/b2bridge/headless.ts";

const L1 = "gid://shopify/CompanyLocation/111";
const L2 = "gid://shopify/CompanyLocation/222";

const customerWith = (ids) => ({
  id: "gid://shopify/Customer/42",
  companyContacts: ids
    ? {
        edges: [
          {
            node: {
              company: {
                locations: { edges: ids.map((id) => ({ node: { id } })) },
              },
            },
          },
        ],
      }
    : { edges: [] },
});

test("the location a buyer orders for: their choice, else their first", () => {
  assert.deepEqual(companyLocationIds(customerWith([L1, L2])), [L1, L2]);
  assert.deepEqual(companyLocationIds(customerWith(null)), []);
  assert.equal(effectiveCompanyLocationId(L2, [L1, L2]), L2);
  assert.equal(effectiveCompanyLocationId(undefined, [L1, L2]), L1);
  // A choice that is no longer one of theirs is not sent.
  assert.equal(effectiveCompanyLocationId("gid://x/9", [L1, L2]), L1);
  assert.equal(effectiveCompanyLocationId(L1, []), null);
});

/** Runs Maison's cart pricing and returns the body it sent to B2Bridge. */
async function bodySentToB2Bridge({ chosen, locations, override }) {
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    sent.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response(
      JSON.stringify({
        success: true,
        currency: "EUR",
        shopCurrency: "USD",
        lines: [
          {
            variantId: "gid://shopify/ProductVariant/7",
            productId: "gid://shopify/Product/1",
            quantity: 10,
            originalUnitPrice: 325,
            unitPrice: 260,
            lineTotal: 2600,
            hasRule: true,
            minimum: null,
            maximum: null,
            increment: 1,
          },
        ],
        subtotal: 2600,
        errors: [],
        canCheckout: true,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
  try {
    const context = {
      env: {
        HEADLESS_B2B_TOKEN: "test-key",
        PUBLIC_STORE_DOMAIN: "shop.myshopify.com",
        B2BRIDGE_DEV_CUSTOMER_ID: override,
      },
      customerAccount: {
        isLoggedIn: async () => true,
        graphql: async (query, options) =>
          query === COMPANY_LOCATION_MARKET_QUERY
            ? {
                data: {
                  companyLocation: {
                    id: options.variables.id,
                    market: { id: "gid://shopify/Market/30704763102" },
                    shippingAddress: { countryCode: "DE" },
                  },
                },
              }
            : { data: { customer: customerWith(locations) } },
        getBuyer: async () => ({
          customerAccessToken: "token",
          companyLocationId: chosen,
        }),
      },
      storefront: {
        graphql: async (query, options) => {
          const variables = hydrogenVariables(query, options?.variables, {
            country: "CA",
            language: "EN",
          });
          if (query === COUNTRY_LOCALIZATION_QUERY) {
            return {
              data: {
                localization: { country: { isoCode: variables.marketCountry } },
              },
            };
          }
          assert.equal(query, MARKET_QUERY);
          return {
            data: {
              localization: {
                market: { id: "gid://shopify/Market/30496850142" },
                country: { isoCode: variables.country },
              },
            },
          };
        },
      },
      cart: {
        get: async () => ({
          id: "gid://shopify/Cart/abc",
          attributes: [],
          lines: {
            nodes: [
              {
                id: "gid://shopify/CartLine/1",
                quantity: 10,
                attributes: [],
                merchandise: {
                  id: "gid://shopify/ProductVariant/7",
                  product: { handle: "test-product" },
                },
              },
            ],
          },
        }),
      },
    };
    const result = await loadCartPricing(context, "/api/b2b-cart-pricing");
    assert.equal(result.status, "priced");
    assert.equal(sent.length, 1);
    assert.match(sent[0].url, /\/headless\/cart-pricing$/);
    return sent[0].body;
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("cart pricing sends the location the buyer chose", async () => {
  const body = await bodySentToB2Bridge({
    chosen: L2,
    locations: [L1, L2],
    override: "99",
  });
  assert.equal(body.customerId, "42");
  assert.equal(body.companyLocationId, L2);
  // The location's market (Global/DE), not the page's (Canada).
  assert.deepEqual(body.market, {
    id: "gid://shopify/Market/30704763102",
    countryCode: "DE",
  });
});

test("cart pricing sends the first location until the buyer chooses", async () => {
  const body = await bodySentToB2Bridge({
    chosen: undefined,
    locations: [L1, L2],
  });
  assert.equal(body.companyLocationId, L1);
});

test("a buyer who is no company contact sends no location", async () => {
  const body = await bodySentToB2Bridge({ chosen: L1, locations: null });
  assert.equal("companyLocationId" in body, false);
  // No location: the page's market.
  assert.equal(body.market.countryCode, "CA");
});

test("the pricing identity is what the server cart and the cart store share", () => {
  // An answer whose key differs from the cart store's is dropped, and the
  // cart shows Shopify's price. The location and country are not in it: a
  // cart store without them must still match the server's cart with them.
  const withLocation = {
    buyerIdentity: {
      customer: { id: "gid://shopify/Customer/42" },
      countryCode: "CA",
      purchasingCompany: { location: { id: L1 } },
    },
  };
  const bare = {
    buyerIdentity: { customer: { id: "gid://shopify/Customer/42" } },
  };
  assert.equal(
    cartPricingIdentity(withLocation, "/api/b2b-cart-pricing"),
    cartPricingIdentity(bare, "/api/b2b-cart-pricing"),
  );
});
