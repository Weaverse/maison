import {
  createShopifyRouteHandler,
  type ShopifyRouteHandlerContext,
  type ShopifyRouteHandlerResult,
} from "@shopify/hydrogen";
import {
  type AnyCustomerAccountDocument,
  CUSTOMER_ACCOUNT_LOGOUT_PATH,
  type CustomerAccountClient,
  type CustomerAccountGqlRestParam,
  type CustomerSession,
  createCustomerAccountClient,
  createCustomerAccountServerHandlers,
  createCustomerSession,
  CustomerAccountApiError,
} from "@shopify/hydrogen/customer-account";
import { redirectDocument } from "react-router";
import type { AppSession } from "~/.server/session";
import { resolveRequestLocale, type Storefront } from "~/.server/storefront";
import {
  companyLocationFor,
  type StoredCompanyLocation,
  sessionCustomerSubject,
} from "~/utils/cart-owner.account";
import { EXPIRED_CART_COOKIE } from "~/utils/cart-ownership";
import { customerAccountLoginPath } from "~/utils/customer-account";
import { prefixPathWithLocale, stripLocalePrefix } from "~/utils/locale";

const CUSTOMER_ACCOUNT_HANDLER_PATH =
  /^\/account\/(login|authorize|refresh|logout)$/;

/**
 * The session key holding the B2B company location the buyer chose, with the
 * customer who chose it (`StoredCompanyLocation`). Classic Hydrogen kept it
 * in its own customer-account session data; the 2026.10 customer session
 * does not model B2B, so the theme keeps it.
 */
export const COMPANY_LOCATION_KEY = "companyLocationId";

/**
 * Hydrogen's `POST /account/logout`, plus what the theme keeps beside the
 * customer session.
 *
 * Hydrogen clears only its own customer data. The theme also forgets the B2B
 * company location, and lets go of the cart: it keeps the buyer's lines and
 * `b2b_*` checkout attributes, so the next person to sign in on this browser
 * would otherwise find them. Expiring the cookie makes their first add start
 * a new cart, and `server.ts` drops the cart's ownership marker with it.
 */
export function themeLogoutHandler<
  Context extends Pick<ShopifyRouteHandlerContext, "sessionManager">,
>(logout: (context: Context) => Promise<ShopifyRouteHandlerResult>) {
  return createShopifyRouteHandler(
    CUSTOMER_ACCOUNT_LOGOUT_PATH,
    "POST",
    async (context: Context) => {
      const result = await logout(context);
      // Hydrogen refuses a cross-origin sign-out with an error; nothing is
      // cleared then.
      if (result.type === "error") {
        return result;
      }
      context.sessionManager.removeSessionItem(COMPANY_LOCATION_KEY);
      const headers = new Headers(result.headers);
      headers.append("Set-Cookie", EXPIRED_CART_COOKIE);
      return { ...result, headers };
    },
  );
}

// Reused across requests in the same isolate, so concurrent token refreshes
// for one customer share a single request to Shopify.
let cached:
  | {
      key: string;
      session: CustomerSession;
      handlers: ReturnType<typeof createThemeAccountHandlers>;
    }
  | undefined;

/** Hydrogen's Customer Account handlers, with the theme's sign-out. */
function createThemeAccountHandlers(customerSession: CustomerSession) {
  const handlers = createCustomerAccountServerHandlers({
    customerSession,
    // A sign-in that carries no `return_to` lands on the account page.
    defaultPostLoginRedirectPathname: "/account",
  });
  return { ...handlers, logout: themeLogoutHandler(handlers.logout) };
}

/** Whether this storefront has Customer Accounts configured. */
export function hasCustomerAccounts(env: Env) {
  if (!(env.SHOP_ID && env.PUBLIC_CUSTOMER_ACCOUNT_API_CLIENT_ID)) {
    return false;
  }
  // `createCustomerSession` throws on a non-numeric shop ID; a misconfigured
  // value must disable accounts, not take every page down with a 500.
  if (!/^\d+$/.test(env.SHOP_ID)) {
    console.warn(
      `[customer-account] SHOP_ID must be the numeric shop ID; got "${env.SHOP_ID}". Customer Accounts are disabled.`,
    );
    return false;
  }
  return true;
}

/**
 * The shop's customer session and route handlers, or `undefined` when
 * Customer Accounts are not configured.
 */
function getCustomer(env: Env) {
  if (!hasCustomerAccounts(env)) {
    return;
  }
  const key = `${env.SHOP_ID}:${env.PUBLIC_CUSTOMER_ACCOUNT_API_CLIENT_ID}`;
  if (cached?.key !== key) {
    const session = createCustomerSession({
      shopId: env.SHOP_ID,
      customerAccountApiClientId: env.PUBLIC_CUSTOMER_ACCOUNT_API_CLIENT_ID,
    });
    cached = { key, session, handlers: createThemeAccountHandlers(session) };
  }
  return cached;
}

/**
 * Hydrogen's Customer Account handlers for `handleShopifyRoutes`:
 * `/account/login`, `/account/authorize`, `/account/refresh` and
 * `/account/logout`. None when Customer Accounts are not configured.
 */
export function getCustomerAccountHandlers(env: Env) {
  return getCustomer(env)?.handlers;
}

/**
 * What a failed Customer Account API call throws.
 *
 * A 401 means Shopify no longer accepts the access token (revoked, or the
 * customer signed out elsewhere). Classic Hydrogen cleared the session and
 * sent the shopper to sign in again; the 2026.10 client only throws, which
 * would answer the page with a 500. Here the tokens and the company location
 * go (as on sign-out) and the answer is the login redirect. Anything else is
 * thrown as it came.
 */
export async function signInAgainIfTokenRejected(
  error: unknown,
  {
    session,
    clearTokens,
    loginRedirect,
  }: {
    session: Pick<AppSession, "removeSessionItem">;
    /** `customerSession.logout`; its Shopify logout URL is not used. */
    clearTokens?: () => Promise<unknown>;
    loginRedirect: () => Response;
  },
): Promise<unknown> {
  if (!(error instanceof CustomerAccountApiError && error.status === 401)) {
    return error;
  }
  session.removeSessionItem(COMPANY_LOCATION_KEY);
  await clearTokens?.();
  return loginRedirect();
}

/**
 * The options of `customerAccount.graphql()`: the client's own, minus the
 * access token the wrapper attaches. Optional when the document has no
 * required variables.
 */
type GraphqlOptions<Doc extends AnyCustomerAccountDocument> = Omit<
  CustomerAccountGqlRestParam<Doc>[0],
  "accessToken"
>;
type GraphqlRestParam<Doc extends AnyCustomerAccountDocument> =
  object extends GraphqlOptions<Doc>
    ? [options?: GraphqlOptions<Doc>]
    : [options: GraphqlOptions<Doc>];

/**
 * The Customer Account API as the theme's routes use it (`context.customerAccount`).
 *
 * `graphql` attaches the customer's access token, refreshing it when needed;
 * the refreshed tokens reach the browser because `server.ts` commits the
 * session on every response. Without a session it throws a redirect to the
 * login handler with a localized `return_to`.
 */
export function createCustomerAccount({
  env,
  request,
  session,
  storefront,
}: {
  env: Env;
  request: Request;
  session: AppSession;
  storefront: Storefront;
}) {
  const requestContext = storefront.requestContext;
  const locale = resolveRequestLocale(request);
  const customerSession = getCustomer(env)?.session;
  let client: CustomerAccountClient | undefined;

  function getAccessToken() {
    return (
      customerSession?.getOrRefreshAccessToken(session, requestContext) ??
      Promise.resolve(undefined)
    );
  }

  /**
   * The login handler lives at `/account/login`, so the locale rides in
   * `return_to` and `locale`. The redirect reloads the document: answering a
   * `.data` request, a plain redirect would make React Router route
   * `/account/login` client-side instead of reaching the handler.
   *
   * `return_to` drops React Router's single-fetch `.data` suffix and `/_root`
   * segment and a trailing slash, so it round-trips as a real page path.
   */
  function loginRedirect() {
    const path = new URL(request.url).pathname
      .replace(/\.data$/, "")
      .replace(/\/_root$/, "/")
      .replace(/(.+)\/$/, "$1");
    // Returning to a handler path (reached via a client-side `<Link>` that
    // should have been a plain `<a>`) would start another sign-in.
    const returnTo = CUSTOMER_ACCOUNT_HANDLER_PATH.test(stripLocalePrefix(path))
      ? "/account"
      : path;
    return redirectDocument(customerAccountLoginPath(returnTo, locale));
  }

  async function requireAccessToken() {
    const accessToken = await getAccessToken();
    if (!accessToken) {
      throw loginRedirect();
    }
    return accessToken;
  }

  return {
    async isLoggedIn() {
      return customerSession
        ? customerSession.isLoggedIn(session, requestContext)
        : false;
    },
    getAccessToken,
    /** Throws a localized login redirect when the shopper has no session. */
    async handleAuthStatus() {
      await requireAccessToken();
    },
    /**
     * The signed-in buyer for B2B pricing: the access token and the company
     * location they chose. `undefined` for a guest.
     */
    async getBuyer() {
      const customerAccessToken = await getAccessToken();
      if (!customerAccessToken) {
        return;
      }
      return {
        customerAccessToken,
        // Only a location this customer chose: one left in the session by
        // someone who signed in on this browser before is not theirs.
        companyLocationId: companyLocationFor(
          session.getSessionItem(COMPANY_LOCATION_KEY),
          sessionCustomerSubject(session),
        ),
      };
    },
    /**
     * Remembers the B2B company location the signed-in customer chose, for
     * that customer only, or forgets it.
     */
    setCompanyLocationId(companyLocationId: string | null) {
      const customerSubject = sessionCustomerSubject(session);
      if (companyLocationId && customerSubject) {
        session.setSessionItem(COMPANY_LOCATION_KEY, {
          companyLocationId,
          customerSubject,
        } satisfies StoredCompanyLocation);
      } else {
        session.removeSessionItem(COMPANY_LOCATION_KEY);
      }
    },
    async graphql<const Doc extends AnyCustomerAccountDocument>(
      doc: Doc,
      ...[options]: GraphqlRestParam<Doc>
    ) {
      const accessToken = await requireAccessToken();
      client ??= createCustomerAccountClient({
        shopId: env.SHOP_ID,
        requestContext,
      });
      // `GraphqlRestParam` is the client's parameter minus `accessToken`;
      // TypeScript cannot re-derive that for a generic `Doc`.
      const rest = [
        { ...options, accessToken },
      ] as CustomerAccountGqlRestParam<Doc>;
      try {
        return await client.graphql(doc, ...rest);
      } catch (error) {
        throw await signInAgainIfTokenRejected(error, {
          session,
          clearTokens: customerSession
            ? () => customerSession.logout(session, requestContext)
            : undefined,
          loginRedirect,
        });
      }
    },
    /**
     * Signs the shopper out without a form post and returns them to their
     * locale's home page: clears the customer session (committed by
     * `server.ts`) and redirects through Shopify's logout when the session
     * held an ID token. Used when the session turns out to be unusable.
     */
    async logout() {
      session.removeSessionItem(COMPANY_LOCATION_KEY);
      const home = prefixPathWithLocale("/", locale);
      if (!customerSession) {
        return redirectDocument(home);
      }
      return redirectDocument(
        await customerSession.logout(session, requestContext, {
          postLogoutRedirectUri: home,
        }),
      );
    },
  };
}

export type CustomerAccount = ReturnType<typeof createCustomerAccount>;
