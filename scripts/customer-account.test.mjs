import assert from "node:assert/strict";
import test from "node:test";
import {
  COMPANY_LOCATION_KEY,
  themeLogoutHandler,
} from "../app/.server/customer-account.ts";
import { companyLocationFor } from "../app/utils/cart-owner.account.ts";

function sessionManager(initial = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getSessionOrigin: () => "https://shop.example",
    getSessionItem: (key) => items.get(key),
    setSessionItem: (key, value) => items.set(key, value),
    removeSessionItem: (key) => items.delete(key),
  };
}

const LOCATION_A = {
  companyLocationId: "gid://shopify/CompanyLocation/7",
  customerSubject: "buyer-A",
};

test("signing out forgets the company location and lets go of the cart", async () => {
  const session = sessionManager({ [COMPANY_LOCATION_KEY]: LOCATION_A });
  let signedOut = 0;
  // Hydrogen's own sign-out, which clears only its customer data.
  const logout = themeLogoutHandler(async () => {
    signedOut += 1;
    return { type: "redirect", location: "https://shopify.example/logout" };
  });
  const result = await logout({
    request: new Request("https://shop.example/account/logout", {
      method: "POST",
    }),
    sessionManager: session,
  });

  assert.equal(signedOut, 1);
  assert.equal(result.type, "redirect");
  assert.equal(session.items.has(COMPANY_LOCATION_KEY), false);
  assert.ok(
    new Headers(result.headers)
      .getSetCookie()
      .some((cookie) => /^cart=;.*Max-Age=0/i.test(cookie)),
    "the cart cookie expires on the sign-out response itself",
  );
});

test("a sign-out Hydrogen refuses clears nothing", async () => {
  const session = sessionManager({ [COMPANY_LOCATION_KEY]: LOCATION_A });
  const logout = themeLogoutHandler(async () => ({
    type: "error",
    status: 403,
    error: { code: "forbidden", message: "Cross-origin sign-out" },
  }));
  const result = await logout({
    request: new Request("https://shop.example/account/logout", {
      method: "POST",
    }),
    sessionManager: session,
  });
  assert.equal(result.type, "error");
  assert.deepEqual(session.items.get(COMPANY_LOCATION_KEY), LOCATION_A);
  assert.equal(new Headers(result.headers).getSetCookie().length, 0);
});

test("a company location only ever prices the customer who chose it", () => {
  // A signs out and B signs in on the same browser. Even with A's location
  // still in the session, by whatever path, B is not priced at it.
  assert.equal(
    companyLocationFor(LOCATION_A, "buyer-A"),
    "gid://shopify/CompanyLocation/7",
  );
  assert.equal(companyLocationFor(LOCATION_A, "buyer-B"), undefined);
  // Nobody signed in, or no usable ID token.
  assert.equal(companyLocationFor(LOCATION_A, undefined), undefined);
  // A bare id stored before locations were bound to a customer.
  assert.equal(
    companyLocationFor("gid://shopify/CompanyLocation/7", "buyer-A"),
    undefined,
  );
  assert.equal(companyLocationFor(undefined, "buyer-A"), undefined);
});
