import assert from "node:assert/strict";
import test from "node:test";
import { safeRedirectPath } from "../app/utils/cart.ts";

test("a native cart form post only redirects within the store", () => {
  assert.equal(safeRedirectPath("/vi-vn/cart", "/cart"), "/vi-vn/cart");
  assert.equal(safeRedirectPath("/products/a?x=1", "/cart"), "/products/a?x=1");
  for (const unsafe of [
    "//evil.example",
    "/\\evil.example",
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
