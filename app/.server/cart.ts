import {
  createCartServerHandlers,
  createShopifyRouteHandler,
  getCartId,
  gql,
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
} from "~/utils/cart";
import { SUPPORTED_LOCALES } from "~/utils/const";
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
        const existingCartId = getCartId(request);
        const result = await cartHandlers.post({ ...context, request });
        // Hydrogen creates a cart on the first add without the buyer; attach
        // them right away, as classic Hydrogen's `cartCreate` did.
        const createdCartId =
          !existingCartId && result.type === "json"
            ? (result.data as { cart?: { id?: string } } | undefined)?.cart?.id
            : undefined;
        // The lines are already in it, so a failure here is not undone; the
        // next change syncs again and stops if Shopify still refuses.
        if (
          createdCartId &&
          (cartBuyer.customerAccessToken || cartBuyer.companyLocationId)
        ) {
          await syncCartBuyer(request, storefront, {
            buyer: cartBuyer,
            cartId: createdCartId,
          }).catch((error) => {
            console.warn(
              "[cart] could not attach the buyer to a new cart:",
              error,
            );
          });
        }
        return result;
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
