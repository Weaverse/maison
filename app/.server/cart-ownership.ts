import { createCartCookie, gql } from "@shopify/hydrogen";
import type { CustomerAccount } from "~/.server/customer-account";
import type { AppSession } from "~/.server/session";
import type { Storefront } from "~/.server/storefront";
import { currentCartCustomerSubject } from "~/utils/cart-owner.account";
import {
  type AdoptionOutcome,
  adoptionDisposition,
  adoptionOutcome,
  CART_OWNER_SESSION_KEY,
  type CartCustomerSubject,
  type CartOwnerMarker,
  type CartOwnership,
  cartGate,
  cookieCartId,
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
    // The cookie, never a `?cartId=` parameter (see `cookieCartId`).
    cartId: cookieCartId(request),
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
