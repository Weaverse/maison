/**
 * Serves the store's UCP profile at `/.well-known/ucp`.
 *
 * Hydrogen 2026.10's `handleShopifyRoutes()` proxies this path to the store
 * (`ucp-profile-proxy`), sending only `accept` and the conditional headers.
 * Checked Dec 3, 2026 against `maison-plus-2`: Shopify answered `403
 * text/html` to that request without a User-Agent, and the profile (`200
 * application/json`) to the same request with each non-browser User-Agent
 * tried (curl's, `node`, `Shopify-Hydrogen`, the one below). Hydrogen's proxy
 * passes the 403 on as `{"error":"Shopify UCP profile unavailable"}`, which
 * Maison answered locally. Aspen answers the same on Workers
 * (Weaverse/aspen#41); that it has the same cause is not confirmed. On
 * Oxygen, Shopify serves the path before the app.
 *
 * This is Hydrogen's proxy with a User-Agent. It runs before the app context
 * is built: the profile is public, so the session is never read, no cookie
 * is set and the answer stays cacheable. Drop it once Hydrogen's proxy
 * reaches the store on its own.
 */

const UCP_PATH = "/.well-known/ucp";
const UCP_TIMEOUT_MS = 5000;
const UCP_CACHE_CONTROL =
  "public, max-age=60, s-maxage=60, stale-while-revalidate=300, stale-if-error=300";
const NO_STORE = "no-store";
/** Accepted when checked (see above); `Mozilla/5.0` got a JS challenge. */
const UCP_USER_AGENT = "Maison-Hydrogen-Storefront";
const FORWARDED_REQUEST_HEADERS = ["if-none-match", "if-modified-since"];
const FORWARDED_RESPONSE_HEADERS = ["content-type", "etag", "last-modified"];

type Fetch = typeof fetch;

function storeOrigin(storeDomain: string): string {
  const origin = /^https?:\/\//.test(storeDomain)
    ? storeDomain
    : `https://${storeDomain}`;
  return origin.replace(/\/+$/, "");
}

function errorResponse(status: number, message: string, method: string) {
  return new Response(
    method === "HEAD" ? null : JSON.stringify({ error: message }),
    {
      status,
      headers: {
        "content-type": "application/json",
        "cache-control": NO_STORE,
      },
    },
  );
}

/**
 * The profile response for a `GET`/`HEAD` of `/.well-known/ucp`, or `null`
 * for any other request.
 */
export async function handleUcpProfile(
  request: Request,
  storeDomain: string,
  fetchImpl: Fetch = fetch,
): Promise<Response | null> {
  const url = new URL(request.url);
  const { method } = request;
  if (url.pathname !== UCP_PATH || (method !== "GET" && method !== "HEAD")) {
    return null;
  }
  if (url.searchParams.has("callback")) {
    return errorResponse(400, "JSONP requests are not supported", method);
  }

  const headers = new Headers({
    accept: "application/json",
    "user-agent": UCP_USER_AGENT,
  });
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) {
      headers.set(name, value);
    }
  }

  let upstream: Response;
  try {
    upstream = await fetchImpl(`${storeOrigin(storeDomain)}${UCP_PATH}`, {
      method,
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(UCP_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut =
      error instanceof DOMException && error.name === "TimeoutError";
    console.warn("[ucp] profile request failed:", (error as Error)?.message);
    return errorResponse(
      timedOut ? 504 : 502,
      "Unable to fetch the Shopify UCP profile",
      method,
    );
  }

  if (upstream.status !== 304) {
    if (upstream.status === 404) {
      upstream.body?.cancel().catch(() => undefined);
      return errorResponse(404, "Shopify UCP profile not found", method);
    }
    const contentType = upstream.headers.get("content-type");
    const mediaType = contentType?.split(";", 1)[0]?.trim().toLowerCase();
    const isRedirect = upstream.status >= 300 && upstream.status < 400;
    if (isRedirect || mediaType !== "application/json") {
      upstream.body?.cancel().catch(() => undefined);
      // What Shopify answered, so a refusal on a given host can be told apart
      // from a challenge (`cf-mitigated`) or a redirect.
      console.warn("[ucp] Shopify did not return the profile:", {
        status: upstream.status,
        contentType,
        cfMitigated: upstream.headers.get("cf-mitigated"),
      });
      return errorResponse(
        isRedirect || upstream.ok ? 502 : upstream.status,
        "Shopify UCP profile unavailable",
        method,
      );
    }
  }

  const responseHeaders = new Headers();
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value !== null) {
      responseHeaders.set(name, value);
    }
  }
  responseHeaders.set(
    "cache-control",
    upstream.ok || upstream.status === 304 ? UCP_CACHE_CONTROL : NO_STORE,
  );
  responseHeaders.set("access-control-allow-origin", "*");
  return new Response(method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}
