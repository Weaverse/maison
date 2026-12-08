import { getCartId } from "@shopify/hydrogen";

/** The session key of the signed marker that records who a cart belongs to. */
export const CART_OWNER_SESSION_KEY = "cartOwner";

export interface CartOwnerMarker {
  cartId: string;
  customerSubject: string | null;
}

export const EXPIRED_CART_COOKIE = "cart=; Path=/; Max-Age=0; SameSite=Lax";

const CART_COOKIE_NAME = "cart";
const CART_GID_PREFIX = "gid://shopify/Cart/";

export type CartAccess = "keep" | "adopt" | "reset";

/**
 * How handing a guest cart to a signed-in buyer ended.
 *
 * `refused` is Shopify answering about this cart: it cannot be adopted, and
 * there is nothing to keep. `unreachable` is Shopify not answering at all — a
 * 503, a dropped connection, a transport-level error — which says nothing
 * about the cart, so the shopper must not lose it over one.
 */
export type AdoptionOutcome = "adopted" | "refused" | "unreachable";

export function adoptionOutcome(
  result: {
    cart?: { id?: string } | null;
    errors?: unknown[] | null;
    userErrors?: unknown[] | null;
  } | null,
  error?: unknown,
): AdoptionOutcome {
  if (error || !result) {
    return "unreachable";
  }
  if (result.userErrors?.length) {
    return "refused";
  }
  if (!result.cart?.id || result.errors?.length) {
    return "unreachable";
  }
  return "adopted";
}

/**
 * What an adoption outcome does to the cart the shopper is already holding.
 *
 * `release` gives it up — the cookie expires and the signed marker goes.
 * `withhold` keeps both and only takes the cart out of reach for this one
 * request, so the next can try again. The distinction is the whole point:
 * Shopify being unreachable must never cost a shopper the cart they filled,
 * and this mapping is what holds that line.
 */
export type CartDisposition = "keep" | "withhold" | "release";

export function adoptionDisposition(outcome: AdoptionOutcome): CartDisposition {
  if (outcome === "adopted") {
    return "keep";
  }
  return outcome === "refused" ? "release" : "withhold";
}

/**
 * What a request may do with the cart before anything touches Shopify.
 *
 * `none` is the ordinary case of a browser carrying no cart at all. The rest
 * follow `cartAccess`.
 *
 * Deciding this before `cartId` is even looked at is the point: an account we
 * cannot identify must not be able to create a cart either. Gated behind a
 * cart cookie, a failed token refresh on a browser holding none left the
 * guard off entirely — `addLines` reached Shopify, a cart was created there,
 * and only then did writing its id back fail. The shopper got an error with
 * nothing saved, and every retry left another cart behind.
 */
export type CartGate = "withhold" | "reset" | "adopt" | "keep" | "none";

export function cartGate({
  customerSubject,
  cartId,
  marker,
}: {
  customerSubject: string | null | undefined;
  cartId: string | undefined;
  marker: unknown;
}): CartGate {
  if (customerSubject === undefined) {
    return "withhold";
  }
  if (!cartId) {
    return "none";
  }
  return cartAccess(cartId, marker, customerSubject);
}

/** A missing or malformed signed marker is never evidence of a guest cart. */
export function cartAccess(
  cartId: string,
  marker: unknown,
  customerSubject: string | null,
): CartAccess {
  if (
    !marker ||
    typeof marker !== "object" ||
    !("cartId" in marker) ||
    !("customerSubject" in marker) ||
    marker.cartId !== cartId ||
    !(
      marker.customerSubject === null ||
      (typeof marker.customerSubject === "string" &&
        marker.customerSubject.length > 0)
    )
  ) {
    return "reset";
  }

  if (marker.customerSubject === customerSubject) {
    return "keep";
  }
  return marker.customerSubject === null && customerSubject !== null
    ? "adopt"
    : "reset";
}

/**
 * Paths that create or change a cart. The locale prefix and React Router's
 * `.data` suffix are stripped before matching.
 *
 * Some create one on a plain `GET`: a cart permalink and `/cart/add/:id`
 * both build a cart from the URL alone.
 */
const CART_WRITE_ON_ANY_METHOD = [
  // Cart permalinks, `/cart/<variant>:<quantity>[,...]`.
  /^\/cart\/\d+:\d+(?:,\d+:\d+)*$/,
  // The theme's `/cart/add/:variantId`.
  /^\/cart\/add\/[^/]+$/,
  // The theme's `/discount/:code`, which applies a code or creates a cart
  // with it.
  /^\/discount\/[^/]+$/,
  // Hydrogen's AJAX cart API: `/cart/add.js`, `/cart/change.js`, ...
  /^\/cart\/(?:add|update|change|clear)(?:\.(?:js|json))?$/i,
];
const CART_WRITE_ON_MUTATION = [
  // The theme's cart action.
  /^\/cart$/,
  // Hydrogen's cart handlers, and the theme's cart endpoints under `/api/cart`.
  /^\/api\/cart(?:\/.*)?$/,
  // B2B checkout and settlement change the cart before checking out.
  /^\/api\/b2b-(?:checkout|settle)$/,
  // Agent endpoints can create carts and checkouts.
  /^\/api\/(?:ucp\/)?mcp$/,
];

const LOCALE_PREFIX = /^\/[a-z]{2}-[a-z]{2}(?=\/|$)/i;

function cartPath(pathname: string) {
  const path = pathname
    .replace(/\.data$/, "")
    .replace(/\/_root$/, "/")
    .replace(LOCALE_PREFIX, "");
  return path === "" ? "/" : path.replace(/(.+)\/$/, "$1");
}

/**
 * Whether a request could create or change a cart in Shopify.
 *
 * While the shopper's identity cannot be established (`withhold`), every such
 * request is refused before anything reaches Shopify — with or without a cart
 * cookie, since a browser holding none would otherwise get a brand-new cart
 * under an identity nobody checked (see `cartGate`).
 */
export function isCartWriteRequest(request: Pick<Request, "method" | "url">) {
  const path = cartPath(new URL(request.url).pathname);
  if (CART_WRITE_ON_ANY_METHOD.some((pattern) => pattern.test(path))) {
    return true;
  }
  const isRead = request.method === "GET" || request.method === "HEAD";
  return (
    !isRead && CART_WRITE_ON_MUTATION.some((pattern) => pattern.test(path))
  );
}

/** The response for a cart write refused under an unknown identity. */
export function cartIdentityUnavailableResponse() {
  return new Response("Cart identity unavailable", {
    status: 503,
    headers: { "Cache-Control": "no-store", "Retry-After": "5" },
  });
}

/**
 * The answer to a request that would create or change a cart while the
 * shopper's identity is unknown, or `null` to let it through. `server.ts`
 * calls this before Hydrogen's handlers and the theme's routes.
 */
export function refuseCartWrite(
  identityUnavailable: boolean,
  request: Pick<Request, "method" | "url">,
) {
  return identityUnavailable && isCartWriteRequest(request)
    ? cartIdentityUnavailableResponse()
    : null;
}

/** A cart id as Hydrogen reads it from a cookie: always a cart GID. */
function cartGid(token: string) {
  return token.startsWith(CART_GID_PREFIX) ? token : CART_GID_PREFIX + token;
}

/**
 * The cart the browser holds: the `cart` cookie, as a cart GID.
 *
 * Ownership is decided on the cookie alone. Hydrogen's `getCartId()` prefers
 * a `?cartId=` search parameter, but a URL is not the shopper's cart: judged
 * against the signed marker, a link carrying some other cart id would read as
 * a cart held by the wrong customer and give up the one the shopper really
 * has. The parameter is never let through either (`requestWithCartId`).
 */
export function cookieCartId(request: Request): string | undefined {
  const url = new URL(request.url);
  if (!url.searchParams.has("cartId")) {
    return getCartId(request) ?? undefined;
  }
  url.searchParams.delete("cartId");
  return getCartId(new Request(url, { headers: request.headers })) ?? undefined;
}

/**
 * The request as the cart may see it: carrying `cartId` and nothing else.
 *
 * Hydrogen's handlers read the cart from the `cartId` search parameter first
 * and the `cart` cookie second (`getCartId`). The parameter is always
 * dropped, since ownership is decided on the cookie (`cookieCartId`), and the
 * cookie holds `cartId`, or is removed when the request may use no cart at
 * all. The request is returned unchanged when it already carries exactly
 * that cart and no parameter.
 */
export function requestWithCartId(
  request: Request,
  cartId: string | undefined,
) {
  const url = new URL(request.url);
  if (!url.searchParams.has("cartId") && cookieCartId(request) === cartId) {
    return request;
  }
  url.searchParams.delete("cartId");

  const cookies = (request.headers.get("Cookie") ?? "")
    .split(";")
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie && !cookie.startsWith(`${CART_COOKIE_NAME}=`));
  if (cartId) {
    const token = cartId.startsWith(CART_GID_PREFIX)
      ? cartId.slice(CART_GID_PREFIX.length)
      : cartId;
    cookies.push(`${CART_COOKIE_NAME}=${encodeURIComponent(token)}`);
  }

  const headers = new Headers(request.headers);
  if (cookies.length) {
    headers.set("Cookie", cookies.join("; "));
  } else {
    headers.delete("Cookie");
  }
  return new Request(url, new Request(request, { headers }));
}

/**
 * The cart cookie a response writes, if it writes one: the cart's GID, or
 * `null` when it expires the cookie. The last `cart` cookie wins, as it does
 * in the browser.
 */
export function cartCookieWrite(setCookies: readonly string[]) {
  let write: { cartId: string | null } | undefined;
  for (const cookie of setCookies) {
    const match = cookie.match(/^\s*cart=([^;]*)/);
    if (!match) {
      continue;
    }
    let token = "";
    try {
      token = decodeURIComponent(match[1]);
    } catch {
      token = "";
    }
    const expired = /;\s*max-age=0\b/i.test(cookie) || !token;
    write = { cartId: expired ? null : cartGid(token) };
  }
  return write;
}

/** What this request may do with the cart, decided before anything else runs. */
/** A transient auth failure must not be mistaken for a signed-out customer. */
export type CartCustomerSubject = string | null | undefined;

export type CartOwnership = {
  gate: CartGate;
  /** Who the cart belongs to on this request (see `CartCustomerSubject`). */
  customerSubject: CartCustomerSubject;
  /** The cart this request may use, or `undefined` for none. */
  cartId: string | undefined;
  /**
   * The shopper's identity could not be established, or a guest cart could
   * not be handed over: no cart is read, and no cart may be created or
   * changed. The cookie and marker are kept for the next request.
   */
  identityUnavailable: boolean;
  /** The cart was given up: its cookie expires and its marker is gone. */
  released: boolean;
  /** `Set-Cookie` values the gate itself has to send (an adopted cart's id). */
  cookies: string[];
};

/**
 * Brings the response's cart cookie in line with the ownership decision, and
 * the signed marker in line with the cart cookie.
 *
 * - A cart the response creates or switches to is recorded against this
 *   request's customer, so the next request keeps it.
 * - A cart cookie the response expires takes the marker with it.
 * - A released cart's cookie expires, unless the response sets a new cart.
 * - While the cart is withheld nothing may set a cart: `server.ts` refuses
 *   cart writes before they reach Shopify, and a cart cookie that still turns
 *   up here is dropped rather than bound to an identity nobody checked.
 *
 * Runs before the session is committed. Returns the response to send.
 */
export function finalizeCartCookies(
  response: Response,
  ownership: CartOwnership,
  session: { set(key: string, value: unknown): void; unset(key: string): void },
): Response {
  const routeCookies = response.headers.getSetCookie();
  const written = cartCookieWrite(routeCookies);
  if (!(written || ownership.released || ownership.cookies.length)) {
    return response;
  }

  let keptCookies = routeCookies;
  if (written?.cartId) {
    if (
      ownership.identityUnavailable ||
      ownership.customerSubject === undefined
    ) {
      console.error(
        "[cart] dropped a cart cookie set while the cart identity was unavailable",
      );
      keptCookies = routeCookies.filter(
        (cookie) => cartCookieWrite([cookie]) === undefined,
      );
    } else {
      session.set(CART_OWNER_SESSION_KEY, {
        cartId: written.cartId,
        customerSubject: ownership.customerSubject,
      } satisfies CartOwnerMarker);
    }
  } else if (written) {
    session.unset(CART_OWNER_SESSION_KEY);
  }

  // A fresh response: some responses, such as `Response.redirect()`, have
  // immutable headers.
  const finalized = new Response(response.body, response);
  finalized.headers.delete("Set-Cookie");
  // The gate's own cookies go first, so a cart cookie the route set wins.
  if (!written) {
    if (ownership.released) {
      finalized.headers.append("Set-Cookie", EXPIRED_CART_COOKIE);
    }
    for (const cookie of ownership.cookies) {
      finalized.headers.append("Set-Cookie", cookie);
    }
  }
  for (const cookie of keptCookies) {
    finalized.headers.append("Set-Cookie", cookie);
  }
  return finalized;
}

/**
 * The cart request as Hydrogen's cart handler may see it: a JSON body's
 * `cartId` replaced with the cart the request may use, or removed.
 *
 * Hydrogen's `POST /api/cart` prefers a `cartId` in the JSON body over the
 * `cart` cookie, and the Standard Actions runtime fills it in from the cookie
 * the browser still holds. On the request that gives a cart up, or while one
 * is withheld, that is the very cart the gate took off the request, so
 * stripping the cookie alone would let the body put it back. Form posts carry
 * no cart id; other requests are returned as they are.
 */
export async function requestWithBodyCartId(
  request: Request,
  cartId: string | undefined,
): Promise<Request> {
  if (
    request.method !== "POST" ||
    cartPath(new URL(request.url).pathname) !== "/api/cart" ||
    !(request.headers.get("Content-Type") ?? "").includes("application/json")
  ) {
    return request;
  }
  let body: unknown;
  try {
    body = await request.clone().json();
  } catch {
    // Not JSON after all; Hydrogen rejects it without reading a cart.
    return request;
  }
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    !("cartId" in body)
  ) {
    return request;
  }
  const sent =
    typeof body.cartId === "string" && body.cartId
      ? cartGid(body.cartId)
      : null;
  if (sent === (cartId ?? null)) {
    return request;
  }
  const { cartId: _sent, ...rest } = body as Record<string, unknown>;
  const headers = new Headers(request.headers);
  headers.delete("Content-Length");
  return new Request(request.url, {
    method: "POST",
    headers,
    body: JSON.stringify(cartId ? { ...rest, cartId } : rest),
    signal: request.signal,
  });
}
