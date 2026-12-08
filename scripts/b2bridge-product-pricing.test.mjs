import assert from "node:assert/strict";
import test from "node:test";
import { resolveB2BridgeOverlays } from "../app/utils/b2bridge/client.server.ts";

const env = {
  HEADLESS_B2B_TOKEN: "token",
  PUBLIC_STORE_DOMAIN: "shop.myshopify.com",
};

const GROUP = {
  id: 1,
  name: "Wholesale",
  customer_ids: JSON.stringify(["42"]),
  pricing_rule_ids: JSON.stringify([10, 11]),
};

function rule(id, priority) {
  return {
    id,
    shop_id: 1,
    name: `Rule ${id}`,
    status: 1,
    priority,
    market_condition_type: "ALL",
    discount_type: "PERCENT",
    discount_value: "10",
    pricingListVariants: [
      { variant_id: "500", product_id: "9", price: 90, origin_price: 100 },
    ],
  };
}

/** A `fetchWithCache` answering B2Bridge paths from `routes`. */
function b2bridge(routes) {
  return async (url) => {
    const { pathname, searchParams } = new URL(url);
    const key = searchParams.has("id")
      ? `${pathname}?id=${searchParams.get("id")}`
      : pathname;
    const answer = routes[key];
    if (answer instanceof Error) {
      throw answer;
    }
    return answer ?? { message: "Not found" };
  };
}

const GROUPS = "/api/v1/customer-groups/get-by-domain";
const RULE = (id) => `/api/v1/pricing-lists/get-by-id?id=${id}`;

function resolve(routes, customerId = "42") {
  return resolveB2BridgeOverlays({
    env,
    fetchWithCache: b2bridge(routes),
    customerId,
    customerTags: [],
    country: "CA",
    currencyCode: "CAD",
  });
}

test("a buyer with a rule gets B2Bridge's prices", async () => {
  const result = await resolve({
    [GROUPS]: { success: true, groups: [GROUP] },
    [RULE(10)]: { success: true, rule: rule(10, 1) },
    [RULE(11)]: { success: true, rule: rule(11, 2) },
  });
  assert.equal(result.status, "priced");
  assert.ok(result.overlays.has("500"));
});

test("no B2Bridge price, confirmed by B2Bridge, leaves Shopify's", async () => {
  assert.deepEqual(await resolve({}, null), { status: "none" });
  assert.deepEqual(
    await resolve({ [GROUPS]: { success: true, groups: [GROUP] } }, "7"),
    { status: "none" },
  );
  assert.deepEqual(
    await resolveB2BridgeOverlays({
      env: {},
      fetchWithCache: b2bridge({}),
      customerId: "42",
      country: "CA",
      currencyCode: "CAD",
    }),
    { status: "none" },
  );
});

test("B2Bridge failing is never read as 'no B2Bridge price'", async () => {
  // The group list down, timed out, or refused (HTTP 200 without success).
  for (const groups of [new Error("timeout"), { message: "Invalid API key" }]) {
    assert.deepEqual(await resolve({ [GROUPS]: groups }), {
      status: "unavailable",
    });
  }
  // One of the buyer's rules would not load: the one that did may be outranked
  // by it, so its price is not shown either.
  assert.deepEqual(
    await resolve({
      [GROUPS]: { success: true, groups: [GROUP] },
      [RULE(10)]: { success: true, rule: rule(10, 1) },
      [RULE(11)]: new Error("timeout"),
    }),
    { status: "unavailable" },
  );
});
