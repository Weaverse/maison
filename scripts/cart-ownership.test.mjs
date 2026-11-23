import assert from "node:assert/strict";
import test from "node:test";
import { getCartId } from "@shopify/hydrogen";
import { currentCartCustomerSubject } from "../app/utils/cart-owner.account.ts";
import {
  adoptionDisposition,
  adoptionOutcome,
  cartAccess,
  cartCookieWrite,
  cartGate,
  isCartWriteRequest,
  refuseCartWrite,
  requestWithCartId,
} from "../app/utils/cart-ownership.ts";

function idToken(subject) {
  const payload = Buffer.from(JSON.stringify({ sub: subject })).toString(
    "base64url",
  );
  return `header.${payload}.signature`;
}

/** Hydrogen's customer session data: `{ tokens: {...} }`. */
function session(tokens) {
  return { get: () => (tokens ? { tokens } : undefined) };
}

/** A customer account whose access token comes from `getAccessToken`. */
function account(getAccessToken) {
  return { getAccessToken };
}

test("cart ownership is kept, adopted, or reset by signed subject", () => {
  const guest = { cartId: "cart-1", customerSubject: null };
  const buyer = { cartId: "cart-1", customerSubject: "buyer-A" };
  assert.equal(cartAccess("cart-1", guest, null), "keep");
  assert.equal(cartAccess("cart-1", guest, "buyer-A"), "adopt");
  assert.equal(cartAccess("cart-1", buyer, "buyer-A"), "keep");
  assert.equal(cartAccess("cart-1", buyer, "buyer-B"), "reset");
  assert.equal(cartAccess("cart-1", buyer, null), "reset");
  assert.equal(cartAccess("cart-1", null, "buyer-A"), "reset");
  assert.equal(
    cartAccess("cart-1", { ...buyer, cartId: "other" }, "buyer-A"),
    "reset",
  );
});

test("a token refresh does not change the cart owner", async () => {
  const tokens = { accessToken: "first", idToken: idToken("buyer-A") };
  const customerAccount = account(async () => tokens.accessToken);
  assert.equal(
    await currentCartCustomerSubject(customerAccount, session(tokens)),
    "buyer-A",
  );
  tokens.accessToken = "refreshed";
  assert.equal(
    await currentCartCustomerSubject(customerAccount, session(tokens)),
    "buyer-A",
  );
});

test("a transient auth failure is unknown, not a guest", async () => {
  const tokens = { accessToken: "token", idToken: idToken("buyer-A") };
  // Hydrogen keeps the tokens when a refresh gets no answer.
  assert.equal(
    await currentCartCustomerSubject(
      account(async () => undefined),
      session(tokens),
    ),
    undefined,
  );
  assert.equal(
    await currentCartCustomerSubject(
      account(async () => {
        throw new Error("network");
      }),
      session(tokens),
    ),
    undefined,
  );
  assert.equal(
    await currentCartCustomerSubject(
      account(async () => "token"),
      session({ accessToken: "token", idToken: "invalid" }),
    ),
    undefined,
  );
  assert.equal(
    await currentCartCustomerSubject(
      account(async () => "token"),
      session({ accessToken: "token" }),
    ),
    undefined,
  );
  // No tokens at all is a guest.
  assert.equal(
    await currentCartCustomerSubject(
      account(async () => undefined),
      session(null),
    ),
    null,
  );
});

test("a refresh Shopify rejects signs the customer out", async () => {
  // Hydrogen clears the tokens when Shopify rejects the refresh outright.
  let data = { tokens: { refreshToken: "r", idToken: idToken("buyer-A") } };
  const reader = { get: () => data };
  const rejecting = account(async () => {
    data = undefined;
    return undefined;
  });
  assert.equal(await currentCartCustomerSubject(rejecting, reader), null);
});

test("a guest cart survives a Shopify that could not be reached", () => {
  // Shopify answered about this cart: it cannot be handed over, so there is
  // nothing to keep.
  assert.equal(
    adoptionOutcome({
      cart: { id: "cart-1" },
      userErrors: [{ message: "no" }],
    }),
    "refused",
  );

  // Shopify did not answer. None of these say anything about the cart, so the
  // shopper keeps it and the next request tries again.
  assert.equal(adoptionOutcome(null, new Error("503")), "unreachable");
  assert.equal(adoptionOutcome(null), "unreachable");
  assert.equal(adoptionOutcome({ cart: null }), "unreachable");
  assert.equal(
    adoptionOutcome({
      cart: { id: "cart-1" },
      errors: [{ message: "timeout" }],
    }),
    "unreachable",
  );

  assert.equal(adoptionOutcome({ cart: { id: "cart-1" } }), "adopted");
});

test("signing in as somebody else gives the cart up", () => {
  const ownedByA = { cartId: "cart-1", customerSubject: "buyer-A" };
  assert.equal(cartAccess("cart-1", ownedByA, "buyer-B"), "reset");
  assert.equal(cartAccess("cart-1", ownedByA, null), "reset");
  // A cart recorded against a different cart id is not evidence of anything.
  assert.equal(cartAccess("cart-2", ownedByA, "buyer-A"), "reset");
});

test("an unreachable Shopify never costs the shopper their cart", () => {
  // The line this whole branch exists to hold: not reaching Shopify withholds
  // the cart for one request, and only a refusal gives it up. A later edit
  // that flips this would take the cookie and the signed marker with it, so
  // the mapping is asserted here even though it is barely more than a table.
  assert.equal(adoptionDisposition("unreachable"), "withhold");
  assert.equal(adoptionDisposition("refused"), "release");
  assert.equal(adoptionDisposition("adopted"), "keep");

  // The two together, from Shopify's answer to the verdict on the cart. Not
  // end to end: what `context.ts` then does with that verdict — the cookie it
  // writes, the marker it keeps — is beyond anything this can reach.
  assert.equal(
    adoptionDisposition(adoptionOutcome(null, new Error("503"))),
    "withhold",
  );
  assert.equal(
    adoptionDisposition(
      adoptionOutcome({ cart: { id: "c1" }, userErrors: [{ message: "no" }] }),
    ),
    "release",
  );
});

test("an account we cannot identify is gated with or without a cart cookie", () => {
  // The case this gate exists for. With no cookie the guard used to be
  // skipped entirely, so `addLines` reached Shopify, a cart was created
  // there, and writing its id back failed afterwards — an error for the
  // shopper and an orphan cart left behind on every retry.
  assert.equal(
    cartGate({ customerSubject: undefined, cartId: undefined, marker: null }),
    "withhold",
  );
  assert.equal(
    cartGate({
      customerSubject: undefined,
      cartId: "cart-1",
      marker: { cartId: "cart-1", customerSubject: "buyer-A" },
    }),
    "withhold",
  );

  // A browser carrying no cart, for someone we can identify, is nothing to act on.
  assert.equal(
    cartGate({ customerSubject: "buyer-A", cartId: undefined, marker: null }),
    "none",
  );
  assert.equal(
    cartGate({ customerSubject: null, cartId: undefined, marker: null }),
    "none",
  );

  // With an identity and a cart, the gate is `cartAccess`.
  const ownedByA = { cartId: "cart-1", customerSubject: "buyer-A" };
  assert.equal(
    cartGate({
      customerSubject: "buyer-A",
      cartId: "cart-1",
      marker: ownedByA,
    }),
    "keep",
  );
  assert.equal(
    cartGate({
      customerSubject: "buyer-B",
      cartId: "cart-1",
      marker: ownedByA,
    }),
    "reset",
  );
  assert.equal(
    cartGate({
      customerSubject: "buyer-A",
      cartId: "cart-1",
      marker: { cartId: "cart-1", customerSubject: null },
    }),
    "adopt",
  );
  // An old cart with no record at all is let go, not guessed at.
  assert.equal(
    cartGate({ customerSubject: "buyer-A", cartId: "cart-1", marker: null }),
    "reset",
  );
});

const ORIGIN = "https://shop.example";

function request(path, { method = "GET", cookie } = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers: cookie ? { Cookie: cookie } : {},
  });
}

test("every way to create or change a cart is a cart write", () => {
  const writes = [
    // Created from the URL alone, on a GET.
    ["GET", "/cart/41007289663544:1"],
    ["GET", "/vi-vn/cart/41007289663544:1,41007289696312:2"],
    ["GET", "/cart/add/41007289663544"],
    ["GET", "/vi-vn/cart/add/41007289663544.data"],
    // Hydrogen's AJAX cart API.
    ["POST", "/cart/add.js"],
    ["POST", "/vi-vn/cart/change.js"],
    ["POST", "/cart/update"],
    ["POST", "/cart/clear.json"],
    // The theme's cart action, as a form post and as a single fetch.
    ["POST", "/cart"],
    ["POST", "/cart.data"],
    ["POST", "/vi-vn/cart.data"],
    // Hydrogen's cart handlers and the theme's B2B checkout.
    ["POST", "/api/cart"],
    ["POST", "/api/cart/lines"],
    ["POST", "/vi-vn/api/b2b-checkout"],
    ["POST", "/api/b2b-settle"],
    ["POST", "/api/mcp"],
    ["POST", "/api/ucp/mcp"],
  ];
  for (const [method, path] of writes) {
    assert.equal(
      isCartWriteRequest(request(path, { method })),
      true,
      `${method} ${path}`,
    );
  }

  const reads = [
    ["GET", "/cart"],
    ["GET", "/cart.data"],
    ["GET", "/cart.js"],
    ["GET", "/api/cart"],
    ["GET", "/checkout"],
    ["GET", "/products/snowboard"],
    ["POST", "/account/logout"],
    ["POST", "/api/contact"],
  ];
  for (const [method, path] of reads) {
    assert.equal(
      isCartWriteRequest(request(path, { method })),
      false,
      `${method} ${path}`,
    );
  }
});

test("a browser with no cart cookie cannot create one under an unknown identity", async () => {
  // The case `cartGate` exists for, end to end through the order `server.ts`
  // runs in: no cookie and an identity we could not establish. The gate
  // withholds, and every cart write is answered before anything downstream
  // (Hydrogen's handlers, the theme's routes) runs, so nothing reaches
  // Shopify and no orphan cart is left behind.
  const gate = cartGate({
    customerSubject: undefined,
    cartId: undefined,
    marker: null,
  });
  assert.equal(gate, "withhold");

  // `server.ts` asks `refuseCartWrite` before anything downstream runs.
  let downstream = 0;
  async function serve(incoming) {
    const refused = refuseCartWrite(gate === "withhold", incoming);
    if (refused) {
      return refused;
    }
    downstream += 1;
    return new Response("ok");
  }

  for (const incoming of [
    request("/cart/add/41007289663544"),
    request("/cart/41007289663544:1"),
    request("/cart/add.js", { method: "POST" }),
    request("/api/cart", { method: "POST" }),
    request("/cart.data", { method: "POST" }),
  ]) {
    const response = await serve(incoming);
    assert.equal(response.status, 503, incoming.url);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  }
  assert.equal(downstream, 0, "no cart write got past the gate");

  // Reading is still allowed.
  assert.equal((await serve(request("/cart"))).status, 200);
});

test("a withheld or released cart is taken off the request", () => {
  const withCookie = request("/checkout", {
    cookie: "_shopify_y=abc; cart=c1-token; theme=dark",
  });
  assert.equal(getCartId(withCookie), "gid://shopify/Cart/c1-token");

  // No cart allowed: Hydrogen finds none, and other cookies survive.
  const stripped = requestWithCartId(withCookie, undefined);
  assert.equal(getCartId(stripped), null);
  assert.equal(stripped.headers.get("Cookie"), "_shopify_y=abc; theme=dark");

  // The search parameter Hydrogen reads first is dropped too.
  const byParam = request(
    `/checkout?cartId=${encodeURIComponent("gid://shopify/Cart/other")}`,
  );
  assert.equal(getCartId(byParam), "gid://shopify/Cart/other");
  assert.equal(getCartId(requestWithCartId(byParam, undefined)), null);

  // An adopted cart that changed id replaces the old one.
  const adopted = requestWithCartId(withCookie, "gid://shopify/Cart/c2-token");
  assert.equal(getCartId(adopted), "gid://shopify/Cart/c2-token");

  // A request already carrying the allowed cart is left alone.
  assert.equal(
    requestWithCartId(withCookie, "gid://shopify/Cart/c1-token"),
    withCookie,
  );
  const noCart = request("/");
  assert.equal(requestWithCartId(noCart, undefined), noCart);
});

test("the cart cookie a response writes is read the way the browser would", () => {
  assert.equal(cartCookieWrite(["session=abc; Path=/"]), undefined);
  assert.deepEqual(
    cartCookieWrite(["cart=c1-token; Path=/; SameSite=Lax; Max-Age=1209600"]),
    { cartId: "gid://shopify/Cart/c1-token" },
  );
  assert.deepEqual(
    cartCookieWrite(["cart=; Path=/; Max-Age=0; SameSite=Lax"]),
    {
      cartId: null,
    },
  );
  // The last one wins.
  assert.deepEqual(
    cartCookieWrite([
      "cart=; Path=/; Max-Age=0",
      "cart=c2-token; Path=/; Max-Age=1209600",
    ]),
    { cartId: "gid://shopify/Cart/c2-token" },
  );
});
