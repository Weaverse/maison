import assert from "node:assert/strict";
import test from "node:test";
import {
  createShopifyRequestContext,
  defineShopifyI18n,
  parseCartRequest,
} from "@shopify/hydrogen";
import { requestWithBodyCartId } from "../app/utils/cart-ownership.ts";
import {
  buyerSyncOutcome,
  personalizeCartResponse,
} from "../app/utils/cart.ts";

const ORIGIN = "https://shop.example";
const A = "gid://shopify/Cart/a-token";
const B = "gid://shopify/Cart/b-token";

function post(path, body, contentType = "application/json") {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: { "Content-Type": contentType, Cookie: "cart=a-token" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** The cart Hydrogen's `POST /api/cart` would act on, from its own parser. */
async function hydrogenBodyCartId(request) {
  return (await parseCartRequest(request)).cartId;
}

test("a body naming another cart is held to the cart the gate allows", async () => {
  // Cookie A is the buyer's cart; the body names B (what the Standard Actions
  // runtime sends when the browser still holds a cart the gate gave up).
  const lines = [
    { merchandiseId: "gid://shopify/ProductVariant/1", quantity: 1 },
  ];
  const sent = post("/api/cart", { cartId: B, lines });
  assert.equal(await hydrogenBodyCartId(sent.clone()), B);

  const held = await requestWithBodyCartId(sent, A);
  assert.equal(await hydrogenBodyCartId(held), A);
  // The change itself is untouched.
  assert.deepEqual(
    (
      await (
        await requestWithBodyCartId(post("/api/cart", { cartId: B, lines }), A)
      ).json()
    ).lines,
    lines,
  );

  // Under a locale prefix too.
  const prefixed = await requestWithBodyCartId(
    post("/vi-vn/api/cart", { cartId: B, lines }),
    A,
  );
  assert.equal(await hydrogenBodyCartId(prefixed), A);
});

test("with no cart allowed, the body's cart is dropped", async () => {
  const held = await requestWithBodyCartId(
    post("/api/cart", {
      cartId: B,
      lines: [{ merchandiseId: "1", quantity: 1 }],
    }),
    undefined,
  );
  // Hydrogen then falls back to the cookie, which the gate also removed.
  assert.equal(await hydrogenBodyCartId(held), null);
});

test("requests the gate does not need to touch are passed through", async () => {
  const same = post("/api/cart", { cartId: A, note: "hi" });
  assert.equal(await requestWithBodyCartId(same, A), same);
  // A raw token for the allowed cart is the same cart.
  const token = post("/api/cart", { cartId: "a-token", note: "hi" });
  assert.equal(await requestWithBodyCartId(token, A), token);
  const noId = post("/api/cart", { note: "hi" });
  assert.equal(await requestWithBodyCartId(noId, A), noId);
  const form = post(
    "/api/cart",
    "intent=note-update&note=hi",
    "application/x-www-form-urlencoded",
  );
  assert.equal(await requestWithBodyCartId(form, A), form);
  const other = post("/api/contact", { cartId: B });
  assert.equal(await requestWithBodyCartId(other, A), other);
  const get = new Request(`${ORIGIN}/api/cart`);
  assert.equal(await requestWithBodyCartId(get, A), get);
  const broken = post("/api/cart", "{not json");
  assert.equal(await requestWithBodyCartId(broken, A), broken);
});

test("a cart change stops unless the buyer sync went through", () => {
  assert.equal(buyerSyncOutcome([]), "synced");
  assert.equal(
    buyerSyncOutcome([{ code: "INVALID", field: ["cartId"] }]),
    "missing-cart",
  );
  // Country, token or company location refused: the cart stays as it is.
  for (const errors of [
    [{ code: "INVALID", field: ["buyerIdentity", "countryCode"] }],
    [{ code: "INVALID", field: ["buyerIdentity", "companyLocationId"] }],
    [{ code: "CUSTOMER_ACCESS_TOKEN_INVALID", field: null }],
    // A missing cart alongside another refusal is still a refusal.
    [
      { code: "INVALID", field: ["cartId"] },
      { code: "INVALID", field: ["buyerIdentity", "countryCode"] },
    ],
  ]) {
    assert.equal(buyerSyncOutcome(errors), "failed", JSON.stringify(errors));
  }
});

function requestContext() {
  return createShopifyRequestContext({
    request: new Request(`${ORIGIN}/`),
    i18n: defineShopifyI18n({
      defaultLocale: { language: "EN", country: "CA" },
    }),
  });
}

test("a page that carries the buyer's cart is never shared", () => {
  const context = requestContext();
  const data = { cart: { id: A, lines: { nodes: [] } } };
  assert.equal(personalizeCartResponse(context, data), data);
  const headers = new Headers({ "Cache-Control": "public, max-age=3600" });
  context.applyResponseHeaders(headers);
  assert.match(headers.get("Cache-Control"), /private/);
  assert.match(headers.get("Cache-Control"), /no-store/);
});

test("a page with no cart stays cacheable", () => {
  const context = requestContext();
  personalizeCartResponse(context, { cart: null });
  const headers = new Headers({ "Cache-Control": "public, max-age=3600" });
  context.applyResponseHeaders(headers);
  assert.equal(headers.get("Cache-Control"), "public, max-age=3600");
});
