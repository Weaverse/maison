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
 * The request as the cart may see it: carrying `cartId` and nothing else.
 *
 * Hydrogen's handlers read the cart from the `cartId` search parameter first
 * and the `cart` cookie second (`getCartId`), so both are rewritten: the
 * parameter is dropped and the cookie holds `cartId`, or is removed when the
 * request may use no cart at all. The request is returned unchanged when it
 * already carries exactly that cart.
 */
export function requestWithCartId(
  request: Request,
  cartId: string | undefined,
) {
  if ((getCartId(request) ?? undefined) === cartId) {
    return request;
  }
  const url = new URL(request.url);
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
