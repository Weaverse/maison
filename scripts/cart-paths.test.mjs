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
    // Normalized into `//evil.example`, which a second parse reads as
    // another host (re-review of PR #28).
    "/a/..//evil.example",
    "/.//evil.example",
    "/a/%2e%2e//evil.example",
    "/a/../\\evil.example",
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

test("every kept redirect stays on the store when parsed again", () => {
  for (const value of [
    "/vi-vn/cart",
    "/a/../cart",
    "/a/..//evil.example",
    "/.//evil.example",
    "/a/%2e%2e//evil.example",
  ]) {
    const kept = safeRedirectPath(value, "/cart");
    assert.equal(
      new URL(kept, "https://shop.example").origin,
      "https://shop.example",
      value,
    );
    assert.ok(!kept.startsWith("//"), value);
  }
});
