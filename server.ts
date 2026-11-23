import { handleShopifyRedirects, handleShopifyRoutes } from "@shopify/hydrogen";
import { createRequestHandler, RouterContextProvider } from "react-router";
import * as serverBuild from "virtual:react-router/server-build";
import { type AppContext, createAppContext } from "~/.server/context";
import { getCustomerAccountHandlers } from "~/.server/customer-account";
import { getCanonicalLocaleRedirect } from "~/utils/locale";
import { routeTemplates } from "~/utils/route-templates";

const handleRequest = createRequestHandler(serverBuild, process.env.NODE_ENV);

/**
 * Export a fetch handler in module format.
 *
 * Hydrogen 2026.10 is a library: this handler composes the request lifecycle
 * that the classic framework owned.
 *
 * 1. Build the request context and clients.
 * 2. Send the default locale's prefixed URLs to the root.
 * 3. Let Hydrogen answer the routes it owns (Storefront API proxy, checkout
 *    and cart permalinks, Customer Account OAuth, ...).
 * 4. Render the app.
 * 5. Commit the session and apply Shopify's response headers.
 * 6. On a 404, look the path up in Shopify's URL redirects.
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

      const appContext = await createAppContext(request, env, executionContext);
      const { session, storefront } = appContext;
      const requestContext = storefront.requestContext;

      // The default locale answers on `/` and on its own prefix. Send the
      // prefixed form to the root so each page has one canonical address.
      const localeRedirect = getCanonicalLocaleRedirect(
        request,
        appContext.localization,
      );
      if (localeRedirect) {
        // Build against the request's own origin rather than its full URL, so
        // the destination cannot be talked into pointing somewhere else.
        const response = new Response(null, {
          status: 302,
          headers: { Location: String(new URL(localeRedirect, url.origin)) },
        });
        await commitSession(response, appContext);
        requestContext.applyResponseHeaders(response.headers);
        return response;
      }

      const customerAccountHandlers = getCustomerAccountHandlers(env);
      const shopifyRoute = handleShopifyRoutes({
        request,
        requestContext,
        sessionManager: session,
        storefrontClient: storefront,
        routeTemplates,
        handlers: customerAccountHandlers ? [customerAccountHandlers] : [],
      });
      if (shopifyRoute) {
        // Hydrogen has applied its response headers; only the session's own
        // changes (made by the app context, such as a token refresh) remain.
        const response = await shopifyRoute;
        await commitSession(response, appContext);
        return response;
      }

      const routerContext = Object.assign(
        new RouterContextProvider(),
        appContext,
      );
      const response = await handleRequest(request, routerContext);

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
          return redirect;
        }
      }

      await commitSession(response, appContext);
      requestContext.applyResponseHeaders(response.headers);
      return response;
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
