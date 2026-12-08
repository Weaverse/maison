import { handleShopifyRedirects, handleShopifyRoutes } from "@shopify/hydrogen";
import { createRequestHandler, RouterContextProvider } from "react-router";
import * as serverBuild from "virtual:react-router/server-build";
import { cartHandlers, createThemeCartHandlers } from "~/.server/cart";
import { type AppContext, createAppContext } from "~/.server/context";
import { getCustomerAccountHandlers } from "~/.server/customer-account";
import { handleUcpProfile } from "~/.server/ucp-profile";
import {
  b2bridgeOwnsCheckout,
  checkoutRouting,
} from "~/utils/b2bridge/checkout-routing";
import {
  finalizeCartCookies,
  refuseCartWrite,
  requestWithBodyCartId,
  requestWithCartId,
} from "~/utils/cart-ownership";
import {
  getCanonicalLocaleRedirect,
  prefixPathWithLocale,
  stripLocalePrefix,
} from "~/utils/locale";
import { legacyPaginationRedirect } from "~/utils/pagination";
import { keepCookieResponsesPrivate } from "~/utils/response-privacy";
import { routeTemplates } from "~/utils/route-templates";

const handleRequest = createRequestHandler(serverBuild, process.env.NODE_ENV);

/**
 * Export a fetch handler in module format.
 *
 * Hydrogen 2026.10 is a library: this handler composes the request lifecycle
 * that the classic framework owned.
 *
 * 0. Answer `/.well-known/ucp` (public, cacheable) before any of this.
 * 1. Build the request context and clients, and decide whose cart this
 *    request may touch (`resolveCartOwnership`).
 * 2. Refuse cart writes while the shopper's identity is unknown, and hand
 *    everything after this step only the cart the request may use.
 * 3. Send the default locale's prefixed URLs to the root.
 * 4. Keep a buyer whose order B2Bridge takes off Shopify's checkout.
 * 5. Let Hydrogen answer the routes it owns (Storefront API proxy, checkout,
 *    Customer Account OAuth, ...).
 * 6. Render the app.
 * 7. Bring the cart cookie and its ownership marker in line, commit the
 *    session and apply Shopify's response headers.
 * 8. On a 404, look the path up in Shopify's URL redirects.
 */
export default {
  async fetch(
    rawRequest: Request,
    env: Env,
    executionContext: ExecutionContext,
  ): Promise<Response> {
    try {
      const request = toPublicRequest(rawRequest);
      const url = new URL(request.url);

      const method = request.method;
      if ((method === "GET" || method === "HEAD") && request.body) {
        return new Response(`${method} requests cannot have a body`, {
          status: 400,
        });
      }
      if (url.pathname.includes("//")) {
        return new Response(null, {
          status: 301,
          headers: { location: url.pathname.replace(/\/+/g, "/") },
        });
      }

      // Public and cacheable: answered before the session is read.
      const ucpProfile = await handleUcpProfile(
        request,
        env.PUBLIC_STORE_DOMAIN,
      );
      if (ucpProfile) {
        return ucpProfile;
      }

      const appContext = await createAppContext(request, env, executionContext);
      const { cartOwnership, session, storefront } = appContext;
      const requestContext = storefront.requestContext;

      /** Cart cookies, then the session, then Shopify's response headers. */
      async function finalize(
        response: Response,
        { applyShopifyHeaders = true } = {},
      ) {
        const finalized = finalizeCartCookies(response, cartOwnership, session);
        await commitSession(finalized, appContext);
        if (applyShopifyHeaders) {
          requestContext.applyResponseHeaders(finalized.headers);
        } else {
          // Hydrogen set this response's cache headers before the cart and
          // session cookies above were added.
          keepCookieResponsesPrivate(finalized.headers);
        }
        return finalized;
      }

      // An identity we could not establish must not create or change a cart,
      // with or without a cart cookie. Refused here, before Hydrogen's
      // handlers or the theme's routes can reach Shopify.
      const refused = refuseCartWrite(
        cartOwnership.identityUnavailable,
        request,
      );
      if (refused) {
        return finalize(refused);
      }

      // From here on the request carries only the cart it may use: Hydrogen's
      // handlers read the cart from the request (`?cartId=` or the `cart`
      // cookie), so a withheld or released cart is taken off it.
      // A JSON cart change can name its cart in the body, which Hydrogen
      // prefers to the cookie; it is held to the same cart.
      const cartRequest = await requestWithBodyCartId(
        requestWithCartId(request, cartOwnership.cartId),
        cartOwnership.cartId,
      );

      // The default locale answers on `/` and on its own prefix. Send the
      // prefixed form to the root so each page has one canonical address.
      const localeRedirect = getCanonicalLocaleRedirect(
        request,
        appContext.localization,
      );
      if (localeRedirect) {
        // Build against the request's own origin rather than its full URL, so
        // the destination cannot be talked into pointing somewhere else.
        return finalize(
          new Response(null, {
            status: 302,
            headers: { Location: String(new URL(localeRedirect, url.origin)) },
          }),
        );
      }

      // Classic pagination links (`?cursor=&direction=`) point at the same
      // page under the `?after=`/`?before=` params the port reads.
      const paginationRedirect =
        (method === "GET" || method === "HEAD") &&
        !url.pathname.endsWith(".data")
          ? legacyPaginationRedirect(url)
          : null;
      if (paginationRedirect) {
        return finalize(
          new Response(null, {
            status: 301,
            headers: {
              Location: String(new URL(paginationRedirect, url.origin)),
            },
          }),
        );
      }

      // A signed-in buyer's prices and order come from B2Bridge, paid through
      // a draft order from the cart page (`/api/b2b-checkout`); an unknown
      // identity counts as signed in (`b2bridgeOwnsCheckout`). Hydrogen's
      // `/checkout` and `/buy/...` would take that buyer to Shopify's checkout
      // at Shopify's price, so they are sent to the cart instead.
      //
      // Hydrogen answers cart permalinks (`/cart/<variant>:<qty>`) with
      // Shopify's Online Store permalink and defaults them to Shop Pay. That is
      // what the Shop Pay button links to (it always passes `payment`), but a
      // merchant's marketing link keeps the theme's own route: a headless cart
      // in the shopper's locale, `?discount=` and the regular checkout. A
      // buyer B2Bridge charges always gets the theme's route, which leaves
      // them at the cart (`checkoutFromPermalink`). See `checkoutRouting`.
      const routing = checkoutRouting({
        pathname: stripLocalePrefix(url.pathname),
        searchParams: url.searchParams,
        b2bridgeCheckout: b2bridgeOwnsCheckout(
          env,
          cartOwnership.customerSubject,
        ),
      });
      if (routing === "cart") {
        return finalize(
          new Response(null, {
            status: 303,
            headers: {
              Location: prefixPathWithLocale("/cart", storefront.locale),
              "Cache-Control": "no-store",
            },
          }),
        );
      }
      const isThemeCartPermalink = routing === "theme-permalink";

      const customerAccountHandlers = getCustomerAccountHandlers(env);
      const shopifyRoute = isThemeCartPermalink
        ? null
        : handleShopifyRoutes({
            request: cartRequest,
            requestContext,
            sessionManager: session,
            storefrontClient: storefront,
            routeTemplates,
            // The theme's cart handlers come first: its `POST /api/cart` syncs
            // the cart's country and buyer, then delegates to Hydrogen's.
            handlers: [
              createThemeCartHandlers({
                getBuyer: appContext.customerAccount.getBuyer,
                setCompanyLocationId:
                  appContext.customerAccount.setCompanyLocationId,
              }),
              cartHandlers,
              ...(customerAccountHandlers ? [customerAccountHandlers] : []),
            ],
          });
      if (shopifyRoute) {
        // Hydrogen has applied its response headers; only the cart cookies
        // and the session's own changes remain.
        return finalize(await shopifyRoute, { applyShopifyHeaders: false });
      }

      const routerContext = Object.assign(
        new RouterContextProvider(),
        appContext,
      );
      const response = await handleRequest(cartRequest, routerContext);

      if (response.status === 404) {
        /**
         * Check Shopify's URL redirects only when the app answered 404. A
         * matched redirect already carries Shopify's response headers.
         */
        const redirect = await handleShopifyRedirects({
          request,
          storefrontClient: storefront,
          routeTemplates,
        });
        if (redirect) {
          return finalize(redirect, { applyShopifyHeaders: false });
        }
      }

      return finalize(response);
    } catch (error) {
      if (error instanceof Response) {
        return error;
      }
      console.error(error);
      return new Response("An unexpected error occurred", { status: 500 });
    }
  },
};

/** Appends the session cookie when the request changed the session. */
async function commitSession(response: Response, { session }: AppContext) {
  const headers = new Headers((await session.commit()) ?? undefined);
  for (const [name, value] of headers) {
    response.headers.append(name, value);
  }
}

/**
 * Behind a proxy that terminates TLS, such as a tunnel, the worker sees
 * `http:` with `x-forwarded-proto: https`. Customer Account OAuth needs the
 * public `https:` origin.
 */
function toPublicRequest(request: Request): Request {
  const url = new URL(request.url);
  if (
    url.protocol !== "http:" ||
    request.headers.get("x-forwarded-proto") !== "https"
  ) {
    return request;
  }
  url.protocol = "https:";
  return new Request(url, request);
}
