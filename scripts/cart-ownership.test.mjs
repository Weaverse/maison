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
  cookieCartId,
  finalizeCartCookies,
  isCartWriteRequest,
  refuseCartWrite,
  requestWithCartId,
} from "../app/utils/cart-ownership.ts";
import { keepCookieResponsesPrivate } from "../app/utils/response-privacy.ts";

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
    ["GET", "/discount/FREESHIPPING"],
    ["GET", "/vi-vn/discount/FREESHIPPING.data"],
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

  // The search parameter is dropped too. Hydrogen read it before the cookie
  // until 2026.10.4, which reads the cookie only; dropping it still keeps any
  // other reader of the URL off a cart the gate did not allow.
  const byParam = request(
    `/checkout?cartId=${encodeURIComponent("gid://shopify/Cart/other")}`,
  );
  assert.equal(getCartId(byParam), null);
  const strippedParam = requestWithCartId(byParam, undefined);
  assert.equal(new URL(strippedParam.url).searchParams.has("cartId"), false);
  assert.equal(getCartId(strippedParam), null);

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

test("a ?cartId= link cannot cost the shopper their cart", () => {
  // The shopper holds cart c1, recorded as theirs. A link points at another
  // cart. Hydrogen's `getCartId()` read the link's cart first until 2026.10.4;
  // it now reads the cookie only, and the gate judges the cookie either way.
  const marker = {
    cartId: "gid://shopify/Cart/c1-token",
    customerSubject: null,
  };
  const linked = request(
    `/products/snowboard?cartId=${encodeURIComponent("gid://shopify/Cart/other")}`,
    { cookie: "cart=c1-token" },
  );
  assert.equal(getCartId(linked), "gid://shopify/Cart/c1-token");

  // Ownership is judged on the cookie, so the cart is kept, not reset.
  const cartId = cookieCartId(linked);
  assert.equal(cartId, "gid://shopify/Cart/c1-token");
  assert.equal(cartGate({ customerSubject: null, cartId, marker }), "keep");

  // And the link's cart never reaches Hydrogen or the routes.
  const forwarded = requestWithCartId(linked, cartId);
  assert.notEqual(forwarded, linked);
  assert.equal(getCartId(forwarded), "gid://shopify/Cart/c1-token");
  assert.equal(new URL(forwarded.url).searchParams.has("cartId"), false);
  assert.equal(new URL(forwarded.url).pathname, "/products/snowboard");

  // With no cookie, a link alone holds no cart: nothing to judge or reset.
  const linkOnly = request(
    `/checkout?cartId=${encodeURIComponent("gid://shopify/Cart/other")}`,
  );
  assert.equal(cookieCartId(linkOnly), undefined);
  assert.equal(
    cartGate({ customerSubject: null, cartId: undefined, marker }),
    "none",
  );
  assert.equal(getCartId(requestWithCartId(linkOnly, undefined)), null);
});

function recordingSession() {
  const writes = [];
  return {
    writes,
    set: (key, value) => writes.push(["set", key, value]),
    unset: (key) => writes.push(["unset", key]),
  };
}

function ownership(overrides) {
  return {
    gate: "keep",
    customerSubject: null,
    cartId: undefined,
    identityUnavailable: false,
    released: false,
    cookies: [],
    ...overrides,
  };
}

test("a Hydrogen response that ends up setting cookies is never shared", () => {
  // A public, cacheable response from one of Hydrogen's handlers that also
  // sets a cart cookie, on a request whose cart is withheld.
  const response = new Response("ok", {
    headers: [
      ["Cache-Control", "public, max-age=60"],
      ["Oxygen-Cache-Control", "public, max-age=3600"],
      ["Surrogate-Control", "max-age=3600"],
      ["Set-Cookie", "cart=c9-token; Path=/; Max-Age=1209600"],
    ],
  });
  const sessionWrites = recordingSession();
  const finalized = finalizeCartCookies(
    response,
    ownership({
      gate: "withhold",
      customerSubject: undefined,
      identityUnavailable: true,
    }),
    sessionWrites,
  );
  // The cart cookie is dropped and nothing is recorded against nobody...
  assert.deepEqual(finalized.headers.getSetCookie(), []);
  assert.deepEqual(sessionWrites.writes, []);

  // ...and the session cookie `server.ts` commits next takes its place: one
  // cookie before, one after. Counting would call this unchanged.
  finalized.headers.append("Set-Cookie", "session=abc; Path=/; HttpOnly");
  assert.equal(
    finalized.headers.getSetCookie().length,
    response.headers.getSetCookie().length,
  );

  assert.equal(keepCookieResponsesPrivate(finalized.headers), true);
  assert.equal(finalized.headers.get("Cache-Control"), "private, no-store");
  assert.equal(finalized.headers.get("Oxygen-Cache-Control"), null);
  assert.equal(finalized.headers.get("Surrogate-Control"), null);
  assert.deepEqual(finalized.headers.getSetCookie(), [
    "session=abc; Path=/; HttpOnly",
  ]);

  // A response without cookies keeps its cache headers.
  const anonymous = new Headers({ "Cache-Control": "public, max-age=60" });
  assert.equal(keepCookieResponsesPrivate(anonymous), false);
  assert.equal(anonymous.get("Cache-Control"), "public, max-age=60");
});

test("a cart a response sets is recorded against the request's customer", () => {
  const sessionWrites = recordingSession();
  const finalized = finalizeCartCookies(
    new Response(null, {
      headers: { "Set-Cookie": "cart=c2-token; Path=/; Max-Age=1209600" },
    }),
    ownership({ customerSubject: "buyer-A" }),
    sessionWrites,
  );
  assert.deepEqual(sessionWrites.writes, [
    [
      "set",
      "cartOwner",
      { cartId: "gid://shopify/Cart/c2-token", customerSubject: "buyer-A" },
    ],
  ]);
  assert.deepEqual(finalized.headers.getSetCookie(), [
    "cart=c2-token; Path=/; Max-Age=1209600",
  ]);

  // A released cart's cookie expires, unless the response sets a new cart.
  const released = finalizeCartCookies(
    new Response(null),
    ownership({ gate: "reset", released: true }),
    recordingSession(),
  );
  assert.deepEqual(released.headers.getSetCookie(), [
    "cart=; Path=/; Max-Age=0; SameSite=Lax",
  ]);
});
