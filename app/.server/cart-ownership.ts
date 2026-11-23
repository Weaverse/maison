import { createCartCookie, getCartId, gql } from "@shopify/hydrogen";
import type { CustomerAccount } from "~/.server/customer-account";
import type { AppSession } from "~/.server/session";
import type { Storefront } from "~/.server/storefront";
import {
  type CartCustomerSubject,
  currentCartCustomerSubject,
} from "~/utils/cart-owner.account";
import {
  type AdoptionOutcome,
  adoptionDisposition,
  adoptionOutcome,
  CART_OWNER_SESSION_KEY,
  type CartGate,
  type CartOwnerMarker,
  cartCookieWrite,
  cartGate,
  EXPIRED_CART_COOKIE,
} from "~/utils/cart-ownership";

const CART_ADOPT_MUTATION = gql(`
  mutation CartOwnerAdopt(
    $cartId: ID!
    $buyerIdentity: CartBuyerIdentityInput!
    $country: CountryCode
    $language: LanguageCode
  ) @inContext(country: $country, language: $language) {
    cartBuyerIdentityUpdate(cartId: $cartId, buyerIdentity: $buyerIdentity) {
      cart {
        id
      }
      userErrors {
        code
        field
        message
      }
    }
  }
`);

/** What this request may do with the cart, decided before anything else runs. */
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
 * Applies the theme's cart-ownership rules to a request (see `cartGate`).
 *
 * The cart cookie alone is not proof of whose cart it is: a signed marker in
 * the session records the customer it was created for. A cart is kept for
 * that customer, handed over when a guest signs in, and given up when anyone
 * else holds it. When the signed-in state cannot be verified, it is withheld
 * for the request instead, and `server.ts` refuses every cart write.
 */
export async function resolveCartOwnership({
  request,
  session,
  storefront,
  customerAccount,
}: {
  request: Request;
  session: AppSession;
  storefront: Storefront;
  customerAccount: CustomerAccount;
}): Promise<CartOwnership> {
  let customerSubject: CartCustomerSubject;
  try {
    customerSubject = await currentCartCustomerSubject(
      customerAccount,
      session,
    );
  } catch {
    customerSubject = undefined;
  }

  const ownership: CartOwnership = {
    gate: "none",
    customerSubject,
    cartId: getCartId(request) ?? undefined,
    identityUnavailable: false,
    released: false,
    cookies: [],
  };

  function release() {
    ownership.cartId = undefined;
    ownership.released = true;
    session.unset(CART_OWNER_SESSION_KEY);
  }

  /**
   * Hold the cart back for this request without giving it up. The cookie and
   * the signed marker stay as they are, so the next request can try again.
   */
  function withhold() {
    ownership.cartId = undefined;
    ownership.identityUnavailable = true;
  }

  // Asked before the cart id is consulted: an account we cannot identify must
  // not reach Shopify at all, cart cookie or no cart cookie.
  ownership.gate = cartGate({
    customerSubject,
    cartId: ownership.cartId,
    marker: session.get(CART_OWNER_SESSION_KEY),
  });

  if (ownership.gate === "withhold") {
    withhold();
  } else if (ownership.gate === "reset") {
    release();
  } else if (ownership.gate === "adopt" && ownership.cartId) {
    // Shopify answering and refusing is a different thing from Shopify not
    // answering: see `adoptionOutcome`. A refusal gives the cart up; an
    // unreachable Shopify holds it back for this request and tries again on
    // the next, so a 503 mid-sign-in costs nobody their cart.
    let outcome: AdoptionOutcome = "unreachable";
    let adoptedCartId: string | undefined;
    try {
      const buyer = await customerAccount.getBuyer();
      if (!buyer?.customerAccessToken) {
        throw new Error("Customer access token unavailable");
      }
      const { data, errors } = await storefront.graphql(CART_ADOPT_MUTATION, {
        variables: {
          cartId: ownership.cartId,
          buyerIdentity: {
            customerAccessToken: buyer.customerAccessToken,
            companyLocationId: buyer.companyLocationId ?? null,
          },
        },
      });
      const payload = data?.cartBuyerIdentityUpdate;
      outcome = adoptionOutcome({
        cart: payload?.cart,
        errors,
        userErrors: payload?.userErrors,
      });
      adoptedCartId = payload?.cart?.id;
    } catch (error) {
      console.warn("[cart] guest cart adoption failed:", error);
      outcome = adoptionOutcome(null, error);
    }

    const disposition = adoptionDisposition(outcome);
    if (disposition === "release") {
      release();
    } else if (disposition === "withhold") {
      withhold();
    } else if (adoptedCartId && typeof customerSubject === "string") {
      if (adoptedCartId !== ownership.cartId) {
        ownership.cookies.push(createCartCookie(adoptedCartId));
      }
      ownership.cartId = adoptedCartId;
      session.set(CART_OWNER_SESSION_KEY, {
        cartId: adoptedCartId,
        customerSubject,
      } satisfies CartOwnerMarker);
    }
  }

  return ownership;
}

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
  session: AppSession,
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
