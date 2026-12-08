import assert from "node:assert/strict";
import test from "node:test";
import {
  getPaginationVariables,
  legacyPaginationRedirect,
} from "../app/utils/pagination.ts";

const redirect = (path) =>
  legacyPaginationRedirect(new URL(path, "https://shop.example"));

test("a classic next-page link keeps its page", () => {
  const to = redirect("/collections/all?cursor=abc&direction=next");
  assert.equal(to, "/collections/all?after=abc");
  // And the port reads that as the page the old link meant.
  assert.deepEqual(
    getPaginationVariables(new Request(`https://shop.example${to}`), {
      pageBy: 8,
    }),
    { first: 8, endCursor: "abc" },
  );
});

test("a classic previous-page link keeps its page", () => {
  const to = redirect("/vi-vn/search?q=hat&cursor=xyz&direction=previous");
  assert.equal(to, "/vi-vn/search?q=hat&before=xyz");
  assert.deepEqual(
    getPaginationVariables(new Request(`https://shop.example${to}`), {
      pageBy: 8,
    }),
    { last: 8, startCursor: "xyz" },
  );
});

test("a cursor without a direction is read as the next page, as classic did", () => {
  assert.equal(redirect("/products?cursor=abc"), "/products?after=abc");
});

test("other params and the hash survive, and namespaced cursors map too", () => {
  assert.equal(
    redirect(
      "/collections/all?filter.v.availability=1&sort_by=price-ascending&cursor=abc&direction=next#grid",
    ),
    "/collections/all?filter.v.availability=1&sort_by=price-ascending&after=abc#grid",
  );
  assert.equal(
    redirect("/account/orders?orders_cursor=c1&orders_direction=previous"),
    "/account/orders?orders_before=c1",
  );
});

test("a URL already on the new params, or with no cursor, is left alone", () => {
  assert.equal(redirect("/collections/all?after=abc"), null);
  assert.equal(redirect("/collections/all?direction=next"), null);
  assert.equal(redirect("/"), null);
  // A stray classic cursor next to a new one is dropped, not allowed to win.
  assert.equal(
    redirect("/collections/all?after=new&cursor=old&direction=next"),
    "/collections/all?after=new",
  );
  // An empty cursor is dropped.
  assert.equal(
    redirect("/collections/all?cursor=&direction=next"),
    "/collections/all",
  );
});

const variablesFor = (path) =>
  getPaginationVariables(new Request(`https://shop.example${path}`), {
    pageBy: 8,
  });

test("a client-side navigation to a classic link loads the same page", () => {
  // `server.ts` only redirects document requests; React Router fetches the
  // `.data` of a client-side navigation, which the loader reads as it is.
  assert.deepEqual(
    variablesFor("/collections/all.data?cursor=abc&direction=next"),
    { first: 8, endCursor: "abc" },
  );
  assert.deepEqual(
    variablesFor("/vi-vn/search.data?q=hat&cursor=xyz&direction=previous"),
    { last: 8, startCursor: "xyz" },
  );
});

test("the redirect and the loader read every classic link the same way", () => {
  for (const path of [
    "/collections/all?cursor=abc&direction=next",
    "/collections/all?cursor=abc&direction=previous",
    "/collections/all?cursor=abc",
    "/collections/all?cursor=&direction=next",
    "/collections/all?after=new&cursor=old&direction=previous",
    "/collections/all?before=new&cursor=old&direction=next",
    "/collections/all?direction=previous",
  ]) {
    const redirected = redirect(path) ?? path;
    assert.deepEqual(variablesFor(path), variablesFor(redirected), path);
  }
});

test("the new params still win, and no cursor is the first page", () => {
  assert.deepEqual(variablesFor("/collections/all?after=a"), {
    first: 8,
    endCursor: "a",
  });
  assert.deepEqual(variablesFor("/collections/all?before=b&after=a"), {
    last: 8,
    startCursor: "b",
  });
  assert.deepEqual(variablesFor("/collections/all"), {
    first: 8,
    endCursor: null,
  });
});
