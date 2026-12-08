import assert from "node:assert/strict";
import test from "node:test";
import { handleUcpProfile } from "../app/.server/ucp-profile.ts";

const STORE = "shop.myshopify.com";
const PROFILE = JSON.stringify({ ucp: { version: "2026-08-25" } });

/** A fake fetch that records its calls and answers with `respond()`. */
function fakeFetch(respond) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    return respond(url, init);
  };
  return { calls, impl };
}

function json(body, init = {}) {
  return new Response(body, {
    status: 200,
    ...init,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...init.headers,
    },
  });
}

function request(path, init) {
  return new Request(`https://maison.example${path}`, init);
}

test("other paths and methods are left to the app", async () => {
  const { calls, impl } = fakeFetch(() => json(PROFILE));
  assert.equal(await handleUcpProfile(request("/"), STORE, impl), null);
  assert.equal(
    await handleUcpProfile(request("/.well-known/ucp/2026-04-08"), STORE, impl),
    null,
  );
  assert.equal(
    await handleUcpProfile(
      request("/.well-known/ucp", { method: "POST", body: "{}" }),
      STORE,
      impl,
    ),
    null,
  );
  assert.equal(calls.length, 0);
});

test("asks the store with a User-Agent and returns the profile", async () => {
  const { calls, impl } = fakeFetch(() =>
    json(PROFILE, {
      headers: { etag: 'W/"abc"', "set-cookie": "a=b", server: "cloudflare" },
    }),
  );
  const response = await handleUcpProfile(
    request("/.well-known/ucp?x=1", {
      headers: { "if-none-match": 'W/"old"', cookie: "session=secret" },
    }),
    STORE,
    impl,
  );

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://shop.myshopify.com/.well-known/ucp");
  const sent = calls[0].init.headers;
  // Shopify's edge refuses a request without one (the reason this exists).
  assert.ok(sent.get("user-agent"));
  assert.equal(sent.get("accept"), "application/json");
  assert.equal(sent.get("if-none-match"), 'W/"old"');
  assert.equal(sent.get("cookie"), null);
  assert.equal(calls[0].init.redirect, "manual");

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ucp: { version: "2026-08-25" },
  });
  assert.equal(response.headers.get("etag"), 'W/"abc"');
  assert.match(response.headers.get("cache-control"), /^public, max-age=60/);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  // Only the profile's own headers: nothing of Shopify's cookies or server.
  assert.equal(response.headers.get("set-cookie"), null);
  assert.equal(response.headers.get("server"), null);
});

test("a full domain or origin in the env is accepted", async () => {
  const { calls, impl } = fakeFetch(() => json(PROFILE));
  await handleUcpProfile(
    request("/.well-known/ucp"),
    "https://shop.myshopify.com/",
    impl,
  );
  assert.equal(calls[0].url, "https://shop.myshopify.com/.well-known/ucp");
});

test("HEAD answers without a body", async () => {
  const { calls, impl } = fakeFetch(() => json(null));
  const response = await handleUcpProfile(
    request("/.well-known/ucp", { method: "HEAD" }),
    STORE,
    impl,
  );
  assert.equal(calls[0].init.method, "HEAD");
  assert.equal(response.status, 200);
  assert.equal(response.body, null);
});

test("304 passes through and stays cacheable", async () => {
  const { impl } = fakeFetch(
    () => new Response(null, { status: 304, headers: { etag: 'W/"abc"' } }),
  );
  const response = await handleUcpProfile(
    request("/.well-known/ucp", { headers: { "if-none-match": 'W/"abc"' } }),
    STORE,
    impl,
  );
  assert.equal(response.status, 304);
  assert.match(response.headers.get("cache-control"), /^public/);
});

test("a challenge or refusal is not passed off as the profile", async (t) => {
  t.mock.method(console, "warn", () => undefined);
  const { impl } = fakeFetch(
    () =>
      new Response("<html>challenge</html>", {
        status: 403,
        headers: { "content-type": "text/html", "cf-mitigated": "challenge" },
      }),
  );
  const response = await handleUcpProfile(
    request("/.well-known/ucp"),
    STORE,
    impl,
  );
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    error: "Shopify UCP profile unavailable",
  });
  // The upstream answer is logged, so a refusal on Workers can be diagnosed.
  assert.equal(
    console.warn.mock.calls[0].arguments[1].cfMitigated,
    "challenge",
  );
});

test("HTML with 200 or a redirect answers 502", async (t) => {
  t.mock.method(console, "warn", () => undefined);
  for (const upstream of [
    new Response("<html/>", { headers: { "content-type": "text/html" } }),
    new Response(null, { status: 302, headers: { location: "/password" } }),
  ]) {
    const { impl } = fakeFetch(() => upstream);
    const response = await handleUcpProfile(
      request("/.well-known/ucp"),
      STORE,
      impl,
    );
    assert.equal(response.status, 502);
  }
});

test("404, timeout and network failure", async (t) => {
  t.mock.method(console, "warn", () => undefined);
  let { impl } = fakeFetch(() => new Response("", { status: 404 }));
  let response = await handleUcpProfile(
    request("/.well-known/ucp"),
    STORE,
    impl,
  );
  assert.equal(response.status, 404);

  ({ impl } = fakeFetch(() => {
    throw new DOMException("timed out", "TimeoutError");
  }));
  response = await handleUcpProfile(request("/.well-known/ucp"), STORE, impl);
  assert.equal(response.status, 504);

  ({ impl } = fakeFetch(() => {
    throw new TypeError("fetch failed");
  }));
  response = await handleUcpProfile(request("/.well-known/ucp"), STORE, impl);
  assert.equal(response.status, 502);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("JSONP is refused without asking the store", async () => {
  const { calls, impl } = fakeFetch(() => json(PROFILE));
  const response = await handleUcpProfile(
    request("/.well-known/ucp?callback=x"),
    STORE,
    impl,
  );
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});
