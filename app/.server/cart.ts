import {
  createCartCookie,
  createCartServerHandlers,
  createShopifyRouteHandler,
  getCartId,
  gql,
  parseCartRequest,
  type ShopifyRouteHandlerContext,
  type ShopifyRouteHandlerResult,
} from "@shopify/hydrogen";
import type { Storefront } from "~/.server/storefront";
import { CACHE_NONE } from "~/utils/cache";
import {
  buyerSyncOutcome,
  CART_API_PATH,
  CART_BUYER_IDENTITY_PATH,
  CART_GIFT_CARDS_PATH,
  safeRedirectPath,
  CART_LINK_UNCONFIRMED_PARAM,
  CART_LINK_UNCONFIRMED_VALUE,
} from "~/utils/cart";
import { SUPPORTED_LOCALES } from "~/utils/const";
import { cookieCartId, requestWithCartId } from "~/utils/cart-ownership";
import { prefixPathWithLocale } from "~/utils/locale";

/**
 * Cart fields the theme renders beyond Hydrogen's default cart fragment.
 * Hydrogen merges this into every cart query and mutation, so the cart store,
 * the `/api/cart` response and `refresh()` all carry them.
 *
 * `Cart.discountAllocations` is deprecated; order-level discounts are read
 * from each line instead (`allDiscountAllocations`, with `lineLevelOnly:
 * false`), next to the line's own (`discountAllocations`).
 */
const CART_FRAGMENT = gql(`
  fragment CartFragment on Cart {
    buyerIdentity {
      countryCode
      purchasingCompany {
        location {
          id
        }
      }
      email
      phone
      customer {
        id
        email
        firstName
        lastName
        displayName
      }
    }
    appliedGiftCards {
      id
      lastCharacters
      amountUsed {
        amount
        currencyCode
      }
    }
    lines(first: 250) {
      nodes {
        discountAllocations {
          discountedAmount {
            amount
            currencyCode
          }
          ... on CartCodeDiscountAllocation {
            code
          }
        }
        allDiscountAllocations: discountAllocations(lineLevelOnly: false) {
          discountedAmount {
            amount
            currencyCode
          }
          ... on CartCodeDiscountAllocation {
            code
          }
        }
        sellingPlanAllocation {
          sellingPlan {
            id
            name
          }
        }
        merchandise {
          ... on ProductVariant {
            availableForSale
            requiresShipping
            price {
              amount
              currencyCode
            }
            compareAtPrice {
              amount
              currencyCode
            }
            quantityRule {
              increment
              minimum
              maximum
            }
            requiresComponents
            components(first: 10) {
              nodes {
                quantity
                productVariant {
                  id
                  title
                  product {
                    handle
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`);

/** Hydrogen's cart handlers at `/api/cart`, with the theme's cart fields. */
export const cartHandlers = createCartServerHandlers({
  fragment: CART_FRAGMENT,
});

type CartContext = Omit<ShopifyRouteHandlerContext, "sessionManager">;

const CART_BUYER_IDENTITY_UPDATE = gql(`
  mutation ThemeCartBuyerIdentity(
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

const CART_GIFT_CARDS_ADD = gql(`
  mutation ThemeCartGiftCardsAdd(
    $cartId: ID!
    $giftCardCodes: [String!]!
    $country: CountryCode
    $language: LanguageCode
  ) @inContext(country: $country, language: $language) {
    cartGiftCardCodesAdd(cartId: $cartId, giftCardCodes: $giftCardCodes) {
      cart {
        appliedGiftCards {
          id
        }
      }
      userErrors {
        code
        field
        message
      }
    }
  }
`);

const CART_GIFT_CARDS_REMOVE = gql(`
  mutation ThemeCartGiftCardsRemove(
    $cartId: ID!
    $appliedGiftCardIds: [ID!]!
    $country: CountryCode
    $language: LanguageCode
  ) @inContext(country: $country, language: $language) {
    cartGiftCardCodesRemove(
      cartId: $cartId
      appliedGiftCardIds: $appliedGiftCardIds
    ) {
      userErrors {
        code
        field
        message
      }
    }
  }
`);

const CART_GIFT_CARDS_QUERY = gql(`
  query ThemeCartGiftCards(
    $cartId: ID!
    $country: CountryCode
    $language: LanguageCode
  ) @inContext(country: $country, language: $language) {
    cart(id: $cartId) {
      appliedGiftCards {
        id
      }
    }
  }
`);

type CartUserError = {
  code?: string | null;
  field?: string[] | null;
  message: string;
};

/** The signed-in buyer a cart should carry into checkout. */
export type CartBuyer = {
  customerAccessToken?: string;
  /** The B2B company location the buyer chose. */
  companyLocationId?: string;
};

/**
 * Moves a cart into the request's country, and onto the signed-in buyer,
 * before it changes.
 *
 * A cart keeps the country it was created in, so a shopper who switches
 * locale would otherwise keep the old country's prices and taxes. The buyer's
 * access token and B2B company location go along, as classic Hydrogen's cart
 * attached them to every cart it created or updated. With a company location,
 * Shopify takes the country from the location, so none is sent.
 */
export async function syncCartBuyer(
  request: Request,
  storefront: Storefront,
  {
    countryCode = storefront.locale.country,
    buyer = {},
    cartId = getCartId(request),
  }: {
    countryCode?: Storefront["locale"]["country"];
    buyer?: CartBuyer;
    cartId?: string | null;
  } = {},
) {
  if (!cartId) {
    return { userErrors: [] as CartUserError[] };
  }
  const { customerAccessToken, companyLocationId } = buyer;
  const result = await storefront.graphql(CART_BUYER_IDENTITY_UPDATE, {
    variables: {
      cartId,
      buyerIdentity: {
        ...(companyLocationId ? { companyLocationId } : { countryCode }),
        ...(customerAccessToken ? { customerAccessToken } : {}),
      },
    },
  });
  if (result.errors?.length) {
    throw new Error(result.errors[0].message);
  }
  return {
    userErrors: (result.data?.cartBuyerIdentityUpdate?.userErrors ??
      []) as CartUserError[],
  };
}

/**
 * Moves the cart to the buyer before a change, and says whether the change
 * may go ahead.
 *
 * It may not when Shopify refuses the move, or does not answer: a cart that
 * stays in the previous country keeps that country's prices and taxes, and a
 * B2B cart that loses its company location loses the prices that depend on
 * it. The cart is then left exactly as it was and the buyer gets an error. A
 * cart that no longer exists is `missing-cart`: the change goes on without
 * it, and Hydrogen creates a new cart in the request's locale.
 */
async function syncBeforeChange(
  request: Request,
  storefront: Storefront,
  buyer: CartBuyer,
): Promise<
  | { outcome: "synced" | "missing-cart" }
  | { outcome: "failed"; result: ShopifyRouteHandlerResult }
> {
  let userErrors: CartUserError[];
  try {
    ({ userErrors } = await syncCartBuyer(request, storefront, { buyer }));
  } catch (error) {
    console.error("[cart] buyer identity sync did not get an answer:", error);
    return {
      outcome: "failed",
      result: {
        type: "error",
        status: 502,
        error: {
          code: "buyer_identity_unavailable",
          message: "The cart could not be updated. Please try again.",
        },
      },
    };
  }
  const outcome = buyerSyncOutcome(userErrors);
  if (outcome !== "failed") {
    return { outcome };
  }
  console.warn("[cart] Shopify refused the buyer identity sync:", userErrors);
  return {
    outcome: "failed",
    result: {
      type: "error",
      status: 409,
      error: {
        code: "buyer_identity_not_synced",
        message:
          userErrors[0]?.message ?? "The cart could not be moved to you.",
      },
    },
  };
}

const CART_CREATE_FOR_BUYER = gql(`
  mutation ThemeCartCreateForBuyer(
    $input: CartInput!
    $country: CountryCode
    $language: LanguageCode
  ) @inContext(country: $country, language: $language) {
    cartCreate(input: $input) {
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

/** Whether the request is a cart add, read the way Hydrogen will read it. */
async function isAddRequest(request: Request) {
  try {
    const { action } = await parseCartRequest(request.clone());
    return action.intent === "add";
  } catch {
    // Hydrogen rejects it without touching a cart.
    return false;
  }
}

/**
 * Creates a cart with the buyer on it: their access token, and their B2B
 * company location or else the request's country. Empty, unless `input`
 * adds to it (discount codes). A refusal or no answer creates nothing and
 * returns the error to send.
 */
export async function createBuyerCart(
  storefront: Storefront,
  buyer: CartBuyer,
  input: { discountCodes?: string[] } = {},
): Promise<
  | { outcome: "created"; cartId: string }
  | { outcome: "failed"; result: ShopifyRouteHandlerResult }
> {
  const { customerAccessToken, companyLocationId } = buyer;
  try {
    const { data, errors } = await storefront.graphql(CART_CREATE_FOR_BUYER, {
      variables: {
        input: {
          ...input,
          buyerIdentity: {
            ...(companyLocationId
              ? { companyLocationId }
              : { countryCode: storefront.locale.country }),
            ...(customerAccessToken ? { customerAccessToken } : {}),
          },
        },
      },
    });
    const payload = data?.cartCreate;
    const cartId = payload?.cart?.id;
    if (!errors?.length && !payload?.userErrors.length && cartId) {
      return { outcome: "created", cartId };
    }
    console.warn("[cart] Shopify refused a cart for the buyer:", {
      errors,
      userErrors: payload?.userErrors,
    });
    return {
      outcome: "failed",
      result: {
        type: "error",
        status: 409,
        error: {
          code: "buyer_identity_not_synced",
          message:
            payload?.userErrors[0]?.message ??
            "The cart could not be created for you.",
        },
      },
    };
  } catch (error) {
    console.error("[cart] creating the buyer's cart got no answer:", error);
    return {
      outcome: "failed",
      result: {
        type: "error",
        status: 502,
        error: {
          code: "buyer_identity_unavailable",
          message: "The cart could not be updated. Please try again.",
        },
      },
    };
  }
}

/** `request` without its `cart` cookie. */
function withoutCartCookie(request: Request) {
  const headers = new Headers(request.headers);
  const cookies = (headers.get("Cookie") ?? "")
    .split(";")
    .filter((cookie) => !cookie.trim().startsWith("cart="));
  headers.set("Cookie", cookies.join(";"));
  return new Request(request, { headers });
}

function isFormRequest(request: Request) {
  const type = request.headers.get("Content-Type") ?? "";
  return (
    type.includes("application/x-www-form-urlencoded") ||
    type.includes("multipart/form-data")
  );
}

async function readBody(request: Request) {
  if (isFormRequest(request)) {
    return { form: await request.formData(), json: null };
  }
  const json = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  return { form: null, json };
}

/**
 * Where a native (no-JS) form post lands: a same-origin `redirectTo`, else the
 * cart page of the locale the shopper submitted from.
 */
function formRedirect(
  storefront: Storefront,
  redirectTo: FormDataEntryValue | null,
): ShopifyRouteHandlerResult {
  return {
    type: "redirect",
    location: safeRedirectPath(
      redirectTo,
      prefixPathWithLocale("/cart", storefront.locale),
    ),
    status: 303,
  };
}

function missingCart(): ShopifyRouteHandlerResult {
  return {
    type: "error",
    status: 400,
    error: { code: "missing_cart", message: "The request has no cart." },
  };
}

/**
 * The theme's cart endpoints around Hydrogen's, for one request. They must be
 * registered before `cartHandlers`: the first `POST /api/cart` match wins, and
 * this one syncs the cart's country and buyer and then delegates to Hydrogen.
 *
 * `getBuyer` resolves the signed-in buyer (`undefined` for a guest), and
 * `setCompanyLocationId` remembers the B2B location they pick.
 */
export function createThemeCartHandlers({
  getBuyer,
  setCompanyLocationId,
}: {
  getBuyer: () => Promise<CartBuyer | undefined>;
  setCompanyLocationId: (companyLocationId: string | null) => void;
}) {
  async function buyer(): Promise<CartBuyer> {
    return (await getBuyer().catch(() => undefined)) ?? {};
  }

  return {
    post: createShopifyRouteHandler(
      CART_API_PATH,
      "POST",
      async (context: CartContext) => {
        const storefront = context.storefrontClient as Storefront;
        const cartBuyer = await buyer();
        const synced = await syncBeforeChange(
          context.request,
          storefront,
          cartBuyer,
        );
        if (synced.outcome === "failed") {
          return synced.result;
        }
        // The cookie can outlive its cart (expired, or completed at checkout).
        // Hydrogen would add to that cart and fail; without the cookie it
        // creates a fresh cart and sets the new cookie.
        const request =
          synced.outcome === "missing-cart"
            ? withoutCartCookie(context.request)
            : context.request;
        // The buyer's first add creates the cart. Classic Hydrogen created it
        // with the buyer already on it; Hydrogen 2026.10 creates it from the
        // lines alone. So a signed-in buyer's cart is created here first,
        // carrying their access token and B2B company location, and the lines
        // go into it. Should Shopify refuse that cart, nothing is created and
        // nothing is added: there is never a cart that checks out without
        // the buyer on it.
        let cartRequest = request;
        let createdCartId: string | undefined;
        if (
          !getCartId(request) &&
          (cartBuyer.customerAccessToken || cartBuyer.companyLocationId) &&
          (await isAddRequest(request))
        ) {
          const created = await createBuyerCart(storefront, cartBuyer);
          if (created.outcome === "failed") {
            return created.result;
          }
          createdCartId = created.cartId;
          cartRequest = requestWithCartId(request, createdCartId);
        }
        const result = await cartHandlers.post({
          ...context,
          request: cartRequest,
        });
        if (!createdCartId) {
          return result;
        }
        // Hydrogen sets the cookie only for a cart it created; this one was
        // created here.
        const headers = new Headers(result.headers);
        headers.append("Set-Cookie", createCartCookie(createdCartId));
        return { ...result, headers };
      },
    ),

    /**
     * Sets the cart's country (`countryCode`, from the country selector) or
     * B2B company location (`companyLocationId`, from the location selector;
     * an empty value clears it).
     */
    buyerIdentity: createShopifyRouteHandler(
      CART_BUYER_IDENTITY_PATH,
      "POST",
      async ({ request, ...context }: CartContext) => {
        const storefront = context.storefrontClient as Storefront;
        const { form, json } = await readBody(request);
        const field = (key: string) => {
          const value = form ? form.get(key) : json?.[key];
          return typeof value === "string" ? value.trim() : undefined;
        };

        const cartBuyer = await buyer();
        const requestedLocation = field("companyLocationId");
        if (requestedLocation !== undefined) {
          // Only a signed-in buyer has company locations to pick from.
          if (!cartBuyer.customerAccessToken) {
            return {
              type: "error",
              status: 401,
              error: {
                code: "unauthenticated",
                message: "Sign in to choose a company location.",
              },
            };
          }
          cartBuyer.companyLocationId = requestedLocation || undefined;
        }

        // Only a country the theme sells in may become the cart's country.
        const requestedCountry = field("countryCode")?.toUpperCase();
        const countryCode =
          SUPPORTED_LOCALES.find(
            (locale) => locale.country === requestedCountry,
          )?.country ?? storefront.locale.country;

        const { userErrors } = await syncCartBuyer(request, storefront, {
          countryCode,
          buyer: cartBuyer,
        });
        // Remembered for the product and collection pages' B2B prices, but
        // only once Shopify accepted it for the cart (it checks the location
        // belongs to the buyer). Without a cart there is nothing to check
        // against yet; the first cart change syncs it and reports a mismatch.
        if (requestedLocation !== undefined && userErrors.length === 0) {
          setCompanyLocationId(requestedLocation || null);
        }
        if (form) {
          return formRedirect(storefront, form.get("redirectTo"));
        }
        return { type: "json", data: { userErrors } };
      },
    ),

    /**
     * Applies or removes gift card codes. `intent` is `add` (with
     * `giftCardCodes`) or `remove` (with `appliedGiftCardIds`).
     *
     * Shopify ignores a code it can't apply without returning a user error, so
     * an add that doesn't grow `appliedGiftCards` reports `GIFT_CARD_NOT_APPLIED`.
     */
    giftCards: createShopifyRouteHandler(
      CART_GIFT_CARDS_PATH,
      "POST",
      async ({ request, ...context }: CartContext) => {
        const storefront = context.storefrontClient as Storefront;
        const { form, json } = await readBody(request);
        const intent = String(form?.get("intent") ?? json?.intent ?? "");
        const values = (key: string) =>
          (form
            ? form.getAll(key).map(String)
            : ((json?.[key] as string[] | undefined) ?? [])
          )
            .map((value) => value.trim())
            .filter(Boolean);
        const cartId = getCartId(request);
        if (!cartId) {
          return missingCart();
        }
        const synced = await syncBeforeChange(
          request,
          storefront,
          await buyer(),
        );
        if (synced.outcome === "failed") {
          return synced.result;
        }
        if (synced.outcome === "missing-cart") {
          return missingCart();
        }

        let userErrors: CartUserError[] = [];
        if (intent === "add") {
          const giftCardCodes = values("giftCardCodes");
          const before = await storefront.graphql(CART_GIFT_CARDS_QUERY, {
            variables: { cartId },
            cache: CACHE_NONE,
          });
          if (before.errors?.length) {
            throw new Error(before.errors[0].message);
          }
          const result = await storefront.graphql(CART_GIFT_CARDS_ADD, {
            variables: { cartId, giftCardCodes },
          });
          if (result.errors?.length) {
            throw new Error(result.errors[0].message);
          }
          const payload = result.data?.cartGiftCardCodesAdd;
          userErrors = (payload?.userErrors ?? []) as CartUserError[];
          const appliedBefore = before.data?.cart?.appliedGiftCards.length ?? 0;
          const appliedAfter = payload?.cart?.appliedGiftCards.length ?? 0;
          if (
            giftCardCodes.length > 0 &&
            userErrors.length === 0 &&
            appliedAfter <= appliedBefore
          ) {
            userErrors = [
              {
                code: "GIFT_CARD_NOT_APPLIED",
                field: ["giftCardCodes"],
                message: "This gift card code could not be applied.",
              },
            ];
          }
        } else if (intent === "remove") {
          const result = await storefront.graphql(CART_GIFT_CARDS_REMOVE, {
            variables: {
              cartId,
              appliedGiftCardIds: values("appliedGiftCardIds"),
            },
          });
          if (result.errors?.length) {
            throw new Error(result.errors[0].message);
          }
          userErrors = (result.data?.cartGiftCardCodesRemove?.userErrors ??
            []) as CartUserError[];
        } else {
          return {
            type: "error",
            status: 400,
            error: {
              code: "invalid_cart_request",
              message: "intent must be add or remove.",
            },
          };
        }

        if (form) {
          return formRedirect(storefront, form.get("redirectTo"));
        }
        return { type: "json", data: { userErrors } };
      },
    ),
  };
}

const SERVER_CART_LINES_UPDATE = gql(`
  mutation ThemeServerCartLinesUpdate(
    $cartId: ID!
    $lines: [CartLineUpdateInput!]!
    $country: CountryCode
    $language: LanguageCode
  ) @inContext(country: $country, language: $language) {
    cartLinesUpdate(cartId: $cartId, lines: $lines) {
      cart {
        id
        attributes {
          key
          value
        }
        lines(first: 250) {
          nodes {
            id
            quantity
            merchandise {
              ... on ProductVariant {
                id
              }
            }
          }
        }
      }
      userErrors {
        code
        field
        message
      }
    }
  }
`);

const SERVER_CART_LINES_REMOVE = gql(`
  mutation ThemeServerCartLinesRemove(
    $cartId: ID!
    $lineIds: [ID!]!
    $country: CountryCode
    $language: LanguageCode
  ) @inContext(country: $country, language: $language) {
    cartLinesRemove(cartId: $cartId, lineIds: $lineIds) {
      cart {
        id
        attributes {
          key
          value
        }
        lines(first: 250) {
          nodes {
            id
            quantity
            merchandise {
              ... on ProductVariant {
                id
              }
            }
          }
        }
      }
      userErrors {
        code
        field
        message
      }
    }
  }
`);

const SERVER_CART_ATTRIBUTES_UPDATE = gql(`
  mutation ThemeServerCartAttributesUpdate(
    $cartId: ID!
    $attributes: [AttributeInput!]!
    $country: CountryCode
    $language: LanguageCode
  ) @inContext(country: $country, language: $language) {
    cartAttributesUpdate(cartId: $cartId, attributes: $attributes) {
      cart {
        id
        attributes {
          key
          value
        }
        lines(first: 250) {
          nodes {
            id
            quantity
            merchandise {
              ... on ProductVariant {
                id
              }
            }
          }
        }
      }
      userErrors {
        code
        field
        message
      }
    }
  }
`);

type ServerCartMutation =
  | typeof SERVER_CART_LINES_UPDATE
  | typeof SERVER_CART_LINES_REMOVE
  | typeof SERVER_CART_ATTRIBUTES_UPDATE;

/**
 * The cart for server-side flows that change it outside the cart store:
 * B2Bridge's checkout marks and settlement, and the add-by-URL routes.
 *
 * Classic Hydrogen gave every loader `context.cart`; Hydrogen 2026.10 serves
 * the cart only through its handlers. This keeps the few calls those flows
 * make (`get`, `getCartId`, `updateLines`, `removeLines`, `updateAttributes`,
 * `setCartId`) with the same results (`{ cart, userErrors, errors }`), on the
 * cart the ownership gate allowed for this request. `get()` reads through
 * Hydrogen's cart handler, so it carries the theme's cart fragment.
 *
 * While the shopper's identity is unknown there is no cart to read, and every
 * change is refused with a 503 before it reaches Shopify, as before.
 */
export function createServerCart({
  request,
  storefront,
  cartId: allowedCartId,
  identityUnavailable,
}: {
  request: Request;
  storefront: Storefront;
  cartId: string | undefined;
  identityUnavailable: boolean;
}) {
  let currentCartId = allowedCartId;

  function refuseWhileWithheld() {
    if (identityUnavailable) {
      throw new Response("Cart identity unavailable", { status: 503 });
    }
  }

  async function mutate(
    document: ServerCartMutation,
    variables: Record<string, unknown>,
  ) {
    refuseWhileWithheld();
    if (!currentCartId) {
      throw new Error("There is no cart to change");
    }
    const { data, errors } = await storefront.graphql(document, {
      variables: { cartId: currentCartId, ...variables } as never,
    });
    const payload = data
      ? Object.values(data as Record<string, unknown>)[0]
      : undefined;
    const { cart, userErrors } = (payload ?? {}) as {
      cart?: {
        id: string;
        attributes: { key: string; value: string | null }[];
        lines: {
          nodes: {
            id: string;
            quantity: number;
            merchandise: { id?: string };
          }[];
        };
      } | null;
      userErrors?: CartUserError[];
    };
    return { cart: cart ?? null, userErrors: userErrors ?? [], errors };
  }

  return {
    /** The cart this request may use, if any. */
    getCartId() {
      return currentCartId;
    },
    async get() {
      if (!currentCartId) {
        return null;
      }
      const { data } = await cartHandlers.get({
        storefrontClient: storefront,
        request: requestWithCartId(request, currentCartId),
      });
      return data.cart;
    },
    updateLines(lines: { id: string; quantity: number }[]) {
      return mutate(SERVER_CART_LINES_UPDATE, { lines });
    },
    removeLines(lineIds: string[]) {
      return mutate(SERVER_CART_LINES_REMOVE, { lineIds });
    },
    updateAttributes(attributes: { key: string; value: string }[]) {
      return mutate(SERVER_CART_ATTRIBUTES_UPDATE, { attributes });
    },
    /** Points the cart cookie at `cartId`; returns the headers to send. */
    setCartId(cartId: string) {
      refuseWhileWithheld();
      currentCartId = cartId;
      return new Headers({ "Set-Cookie": createCartCookie(cartId) });
    },
  };
}

export type ServerCart = ReturnType<typeof createServerCart>;

/**
 * Runs a cart change through the theme's `POST /api/cart`, for routes that
 * change the cart from a URL rather than a form (`/cart/add/:id`, cart
 * permalinks). Every rule the cart endpoint applies applies here too: the
 * cart moves to the buyer first, a signed-in buyer's new cart is created with
 * them on it, and a refused move stops the change.
 *
 * `request` is the route's request, which carries only the cart the
 * ownership gate allowed; pass it through `requestWithCartId` to act on
 * another cart, or on none to create a new one.
 */
export async function postThemeCart(
  {
    request,
    storefront,
    customerAccount,
  }: {
    request: Request;
    storefront: Storefront;
    customerAccount: {
      getBuyer: () => Promise<CartBuyer | undefined>;
      setCompanyLocationId: (companyLocationId: string | null) => void;
    };
  },
  body: Record<string, unknown>,
) {
  const headers = new Headers({
    "Content-Type": "application/json",
    Accept: "application/json",
  });
  const cookie = request.headers.get("Cookie");
  if (cookie) {
    headers.set("Cookie", cookie);
  }
  const handlers = createThemeCartHandlers({
    getBuyer: customerAccount.getBuyer,
    setCompanyLocationId: customerAccount.setCompanyLocationId,
  });
  const result = await handlers.post({
    request: new Request(new URL(CART_API_PATH, request.url), {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
    storefrontClient: storefront,
    requestContext: storefront.requestContext,
  });
  const data =
    result.type === "json"
      ? (result.data as {
          cart?: { id?: string; checkoutUrl?: string } | null;
          userErrors?: { message: string }[];
        })
      : undefined;
  return {
    result,
    cart: data?.cart ?? null,
    userErrors: data?.userErrors ?? [],
    headers: new Headers(result.headers),
  };
}

type UrlCartContext = Parameters<typeof postThemeCart>[0];

/** The response for a cart link Shopify refused or did not answer. */
function cartLinkFailure(status: number | undefined, message: string) {
  return status === 502
    ? new Response("The cart is unavailable. Please try again.", {
        status: 503,
        headers: { "Cache-Control": "no-store", "Retry-After": "5" },
      })
    : new Response(message, {
        status: 410,
        headers: { "Cache-Control": "no-store" },
      });
}

/**
 * One change of a cart link through the cart endpoint. Hydrogen's handler
 * lets a Storefront API request that got no answer throw; here it is the
 * link's 503 to try again rather than the server's 500.
 */
async function postCartLinkStep(
  context: UrlCartContext,
  body: Record<string, unknown>,
) {
  try {
    return await postThemeCart(context, body);
  } catch (error) {
    console.error("[cart] a cart link change got no answer:", error);
    throw cartLinkFailure(502, "");
  }
}

/**
 * A cart permalink (`/cart/<variant>:<qty>[?discount=CODE]`): a new cart with
 * those lines, and the code, straight to checkout.
 *
 * Classic Hydrogen created the cart with its lines and code in one mutation,
 * so the shopper reached checkout with everything the link promised or not at
 * all. Here the cart is created with the code and the buyer on it, and then
 * the lines go in through the cart endpoint. Either step refused, or not
 * answered, sends the shopper nowhere near checkout and leaves their own cart
 * cookie alone: a 410, as before, or a 503 to try again.
 *
 * `cartPath` is set when B2Bridge takes this buyer's order
 * (`b2bridgeOwnsCheckout`): the cart is left at that path, where B2Bridge
 * prices it and its checkout raises the draft order, instead of at Shopify's
 * checkout, which would charge Shopify's price. That buyer's own cart, when
 * they have one, takes the lines rather than being replaced: it holds the
 * records of B2Bridge invoices not settled yet (`readCheckoutMarks`), which a
 * new cart cookie would orphan.
 */
export async function checkoutFromPermalink(
  context: UrlCartContext,
  {
    lines,
    discount,
    cartPath,
  }: {
    lines: { merchandiseId: string; quantity: number }[];
    discount: string | null;
    cartPath?: string;
  },
): Promise<Response> {
  const expired = "Link may be expired. Try checking the URL.";
  if (cartPath && cookieCartId(context.request)) {
    return addPermalinkToCurrentCart(context, { lines, discount, cartPath });
  }
  const buyer =
    (await context.customerAccount.getBuyer().catch(() => undefined)) ?? {};
  const created = await createBuyerCart(
    context.storefront,
    buyer,
    discount ? { discountCodes: [discount] } : {},
  );
  if (created.outcome === "failed") {
    const failure = created.result as { status?: number };
    throw cartLinkFailure(failure.status, expired);
  }

  const added = await postCartLinkStep(
    { ...context, request: requestWithCartId(context.request, created.cartId) },
    { lines },
  );
  const checkoutUrl = added.cart?.checkoutUrl;
  if (added.result.type !== "json" || added.userErrors.length || !checkoutUrl) {
    const failure = added.result as { status?: number };
    throw cartLinkFailure(failure.status, expired);
  }

  const headers = new Headers({
    "Set-Cookie": createCartCookie(created.cartId),
  });
  for (const cookie of added.headers.getSetCookie()) {
    headers.append("Set-Cookie", cookie);
  }
  headers.set("Location", cartPath ?? checkoutUrl);
  return new Response(null, { status: 302, headers });
}

/**
 * A permalink for a buyer B2Bridge charges who already has a cart: the code,
 * if the link has one, then the lines go into that cart, and the buyer lands
 * on `cartPath`. The request carries only the cart the ownership gate allows,
 * so this is the buyer's own.
 *
 * Two changes on an existing cart cannot be made at once the way `cartCreate`
 * made a new cart with both, so the order is chosen for a link that fails and
 * is opened again. Setting the code is the same change every time, so a
 * refused or unanswered code answers as the permalink does (410 or 503) and
 * the link can be opened again. Adding the lines is not, and comes last:
 *
 * - Refused by Shopify: 410, no lines added. The code may be left set
 *   (replacing the cart's codes, as `/discount/:code` does).
 * - No answer: Shopify may have added them and only the reply was lost, so
 *   the outcome is unknown. Opening the link again could add them twice, so
 *   the buyer is sent to the cart, which shows what it holds and asks them to
 *   check it (`CART_LINK_UNCONFIRMED_PARAM`), rather than told to try again.
 */
async function addPermalinkToCurrentCart(
  context: UrlCartContext,
  {
    lines,
    discount,
    cartPath,
  }: {
    lines: { merchandiseId: string; quantity: number }[];
    discount: string | null;
    cartPath: string;
  },
): Promise<Response> {
  const expired = "Link may be expired. Try checking the URL.";
  const headers = new Headers({ Location: cartPath });
  const keep = (changed: { headers: Headers }) => {
    for (const cookie of changed.headers.getSetCookie()) {
      headers.append("Set-Cookie", cookie);
    }
  };
  const refusedBy = (changed: Awaited<ReturnType<typeof postThemeCart>>) =>
    changed.result.type !== "json" || changed.userErrors.length > 0;

  if (discount) {
    const coded = await postCartLinkStep(context, {
      discountCodes: [discount],
    });
    if (refusedBy(coded)) {
      const failure = coded.result as { status?: number };
      throw cartLinkFailure(failure.status, expired);
    }
    keep(coded);
  }

  let added: Awaited<ReturnType<typeof postThemeCart>>;
  try {
    added = await postThemeCart(context, { lines });
  } catch (error) {
    console.error(
      "[cart] a permalink's lines got no answer; sending the buyer to the cart:",
      error,
    );
    // Not silently: the cart page asks them to check what it holds.
    const unconfirmed = new URL(cartPath, "https://cart.invalid");
    unconfirmed.searchParams.set(
      CART_LINK_UNCONFIRMED_PARAM,
      CART_LINK_UNCONFIRMED_VALUE,
    );
    headers.set("Location", `${unconfirmed.pathname}${unconfirmed.search}`);
    return new Response(null, { status: 302, headers });
  }
  if (refusedBy(added)) {
    const failure = added.result as { status?: number };
    throw cartLinkFailure(failure.status, expired);
  }
  keep(added);
  return new Response(null, { status: 302, headers });
}

/**
 * `/discount/<code>`: applies the code to the cart, or creates a cart with
 * it, then sends the shopper to `location`.
 *
 * A change Shopify refuses or does not answer (the cart could not be moved to
 * the buyer, or created for them) is answered as such rather than as the
 * applied discount the link promised. A code Shopify accepts but finds not
 * applicable to the cart is not a refusal; it shows as such in the cart, as
 * before.
 */
export async function applyDiscountFromUrl(
  context: UrlCartContext & { cart: { getCartId(): string | undefined } },
  { code, location }: { code: string; location: string },
): Promise<Response> {
  const headers = new Headers({ Location: location });
  const refused = "This discount link could not be applied.";

  if (context.cart.getCartId()) {
    const applied = await postCartLinkStep(context, { discountCodes: [code] });
    if (applied.result.type === "error") {
      throw cartLinkFailure(applied.result.status, refused);
    }
    for (const cookie of applied.headers.getSetCookie()) {
      headers.append("Set-Cookie", cookie);
    }
  } else {
    const buyer =
      (await context.customerAccount.getBuyer().catch(() => undefined)) ?? {};
    const created = await createBuyerCart(context.storefront, buyer, {
      discountCodes: [code],
    });
    if (created.outcome === "failed") {
      const failure = created.result as { status?: number };
      throw cartLinkFailure(failure.status, refused);
    }
    headers.append("Set-Cookie", createCartCookie(created.cartId));
  }

  return new Response(null, { status: 303, headers });
}
