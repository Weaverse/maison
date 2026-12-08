import {
  type AppLoadContext,
  type LoaderFunctionArgs,
  redirect,
} from "react-router";
import { EXPIRED_CART_COOKIE } from "~/utils/cart-ownership";

/**
 * Signs the shopper out when the account routes find their session unusable,
 * and lets go of their cart.
 *
 * The cart keeps the same lines and `b2b_*` checkout attributes after a
 * sign-out, so the next person to sign in on this browser could open it and
 * find the previous buyer's lines. Expiring the cookie makes the next add here
 * start a new cart. The cart itself still carries the buyer: classic Hydrogen
 * detached them first, but a cart nobody holds a cookie for is out of reach,
 * and the ownership gate releases any cart still recorded against a customer
 * who is no longer signed in.
 *
 * The sign-out form posts to Hydrogen's own `/account/logout` handler, which
 * answers before this route; this is only `doLogout()` and the redirect a
 * `GET` falls back to.
 */
export async function doLogout(context: AppLoadContext) {
  const response = await context.customerAccount.logout();
  // Appended to a copy rather than to the response: `logout` *sets*
  // `Set-Cookie` to the cleared session, so a header handed to it through
  // `options.headers` is overwritten rather than kept.
  const headers = new Headers(response.headers);
  headers.append("Set-Cookie", EXPIRED_CART_COOKIE);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function loader({ params }: LoaderFunctionArgs) {
  const locale = params.locale;
  return redirect(locale ? `/${locale}` : "/");
}
