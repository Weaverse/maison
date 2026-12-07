import assert from "node:assert/strict";
import test from "node:test";
import { safeRedirectPath } from "../app/utils/cart.ts";

test("a native cart form post only redirects within the store", () => {
  assert.equal(safeRedirectPath("/vi-vn/cart", "/cart"), "/vi-vn/cart");
  assert.equal(safeRedirectPath("/products/a?x=1", "/cart"), "/products/a?x=1");
  for (const unsafe of [
    "//evil.example",
    "/\\evil.example",
    // The URL parser drops tabs and line breaks: each of these resolved to
    // https://evil.example/ while passing a check of the second character.
    "/\t/evil.example",
    "/\n/evil.example",
    "/\r/evil.example",
    "/\t\\evil.example",
    "\t//evil.example",
    "https://evil.example",
    "javascript:alert(1)",
    "cart",
    "",
    null,
    undefined,
  ]) {
    assert.equal(safeRedirectPath(unsafe, "/cart"), "/cart", String(unsafe));
  }
});

test("a kept redirect is the normalized same-origin path", () => {
  assert.equal(safeRedirectPath("/vi-vn/cart#top", "/cart"), "/vi-vn/cart#top");
  // Dot segments resolve within the store, never out of it.
  assert.equal(safeRedirectPath("/a/../cart", "/"), "/cart");
  assert.equal(safeRedirectPath("/../../cart", "/"), "/cart");
});
