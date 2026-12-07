import { useOptimisticVariant } from "~/hooks/use-optimistic-variant";
import { getAdjacentAndFirstAvailableVariants } from "~/utils/product-options";
import { getSelectedProductOptions } from "@weaverse/hydrogen/react-router";
import { useEffect } from "react";
import type { LoaderFunctionArgs, MetaArgs } from "react-router";
import { useLoaderData } from "react-router";
import invariant from "tiny-invariant";
import { CUSTOMER_LOCATIONS_QUERY } from "~/graphql/customer-locations-query.account";
import { PRODUCT_QUERY } from "~/graphql/queries";
import { applyOverlays } from "~/utils/b2bridge/apply";
import {
  companyLocationIds,
  effectiveCompanyLocationId,
} from "~/utils/b2bridge/buyer";
import { loadMarket } from "~/utils/b2bridge/cart.server";
import { fetchCartPricing } from "~/utils/b2bridge/headless.server";
import {
  listPriceOverlays,
  localizeOverlays,
} from "~/utils/b2bridge/product-market-prices";
import { normId } from "~/utils/b2bridge/headless";
import type { VariantOverlay } from "~/utils/b2bridge/types";
import {
  customerIdFromGid,
  devCustomerIdOverride,
  isB2BridgeConfigured,
  type B2BridgeProductPricing,
  resolveB2BridgeOverlays,
} from "~/utils/b2bridge/client.server";
import { CACHE_DEFAULT, routeHeaders } from "~/utils/cache";
import {
  COMBINED_LISTINGS_CONFIGS,
  isCombinedListing,
} from "~/utils/combined-listings";
import { getRecommendedProducts } from "~/utils/product";
import {
  redirectIfCombinedListing,
  redirectIfHandleIsLocalized,
} from "~/utils/redirect";
import { seoPayload } from "~/utils/seo.server";
import { WeaverseContent } from "~/weaverse";

import { unwrapStorefront } from "~/utils/storefront";
import { getSeoMeta } from "~/utils/seo-meta";
import { b2bridgeOwnsCheckout } from "~/utils/b2bridge/checkout-routing";
import { ProductView } from "~/components/root/analytics-views";
export const headers = routeHeaders;

export async function loadB2BCustomerData(args: LoaderFunctionArgs) {
  const { customerAccount } = args.context;

  // Hydrogen 2026: skip Customer Account API calls for guests entirely.
  // getBuyer() throws when OAuth/tunnel isn't configured, which would crash
  // every product page for unauthenticated visitors.
  const isLoggedIn = await customerAccount.isLoggedIn();
  if (!isLoggedIn) {
    return {};
  }

  let buyer: Awaited<ReturnType<typeof customerAccount.getBuyer>> | null = null;
  try {
    buyer = await customerAccount.getBuyer();
  } catch (err) {
    console.warn("[B2B] getBuyer failed:", (err as Error)?.message);
    return {};
  }

  let companyLocationId = buyer?.companyLocationId || null;
  if (buyer) {
    if (buyer.companyLocationId) {
      return {
        buyer,
      };
    }
    try {
      const result = await customerAccount.graphql(CUSTOMER_LOCATIONS_QUERY);
      companyLocationId =
        result.data?.customer?.companyContacts?.edges?.[0]?.node?.company
          ?.locations?.edges?.[0]?.node?.id || null;
    } catch (err) {
      console.warn(
        "[B2B] CUSTOMER_LOCATIONS_QUERY failed:",
        (err as Error)?.message,
      );
    }
    return {
      buyer: {
        ...buyer,
        companyLocationId,
      },
    };
  }
  return {};
}

/**
 * Resolves this buyer's B2Bridge prices, or `null` when B2Bridge should not
 * price the request.
 *
 * Runs alongside the product query rather than after it: the lookup needs only
 * the signed-in customer, not the product, so serialising the two would add a
 * round trip to every wholesale page view.
 */
/** Who and where `cart-pricing` prices the product page for. */
type ListPricing = {
  customerId: string;
  market: { id: string; countryCode: string };
  companyLocationId: string | null;
};

async function loadB2BridgePricing(
  context: LoaderFunctionArgs["context"],
  isLoggedIn: boolean,
  chosenLocationId?: string,
): Promise<
  | Exclude<B2BridgeProductPricing, { status: "priced" }>
  | {
      status: "b2b";
      ruled: Map<string, VariantOverlay>;
      listPricing: ListPricing;
    }
> {
  const { env, weaverse, customerAccount, storefront } = context;
  if (!isB2BridgeConfigured(env)) {
    return { status: "none" };
  }

  // The dev override is only for a browser without a customer session. A real
  // signed-in buyer must keep their own group and company location prices.
  let customerId = isLoggedIn ? null : devCustomerIdOverride(env);
  let companyLocationId: string | null = null;
  if (!customerId) {
    if (!isLoggedIn) {
      return { status: "none" };
    }
    try {
      const result = await customerAccount.graphql(CUSTOMER_LOCATIONS_QUERY);
      customerId = customerIdFromGid(result.data?.customer?.id);
      // The same location the cart and B2Bridge's invoice use: the chosen
      // one while it is still theirs, else their first.
      companyLocationId = effectiveCompanyLocationId(
        chosenLocationId,
        companyLocationIds(result.data?.customer),
      );
    } catch (err) {
      console.warn(
        "[B2Bridge] customer lookup failed:",
        (err as Error)?.message,
      );
      // Signed in, but who is not known: their price is not either.
      return { status: "unavailable" };
    }
    if (!customerId) {
      return { status: "unavailable" };
    }
  }

  // The location's market, as the cart sends it; the page's own market only
  // for a buyer with no company location. A location whose market cannot be
  // read is not priced with the page's instead.
  const market = await loadMarket(context, companyLocationId ?? undefined);
  if (!market) {
    return { status: "unavailable" };
  }

  const pricing = await resolveB2BridgeOverlays({
    env,
    fetchWithCache: weaverse.fetchWithCache,
    customerId,
    // The Customer Account API's `Customer` type has no `tags` field, so the
    // `customer_tags` half of B2Bridge's group binding is unreachable from a
    // headless storefront without an Admin API call. Only `customer_ids` is
    // usable here — worth confirming with B2Bridge that it is authoritative.
    customerTags: [],
    country: market.countryCode,
    currencyCode: storefront.locale.currency,
  });
  if (pricing.status === "unavailable") {
    return pricing;
  }
  // Priced or not by a rule, a B2B buyer's prices are in their location's
  // market, as the cart shows them; `loadMarketPrices` asks `cart-pricing`
  // once the product's variants are known.
  return {
    status: "b2b",
    ruled: pricing.status === "priced" ? pricing.overlays : new Map(),
    listPricing: { customerId, market, companyLocationId },
  };
}

/**
 * The product page's B2Bridge prices, in the buyer's location market.
 *
 * One `cart-pricing` call for every variant at quantity 1. A variant a rule
 * covers keeps its Price List breaks, converted (`localizeOverlays`); any
 * other gets B2Bridge's own price (`listPriceOverlays`). Without the second
 * half, a variant no rule covers showed Shopify's price in the page's market
 * beside the cart's location-market price (US$390 beside CA$470).
 */
async function loadMarketPrices(
  env: Env,
  { customerId, market, companyLocationId }: ListPricing,
  ruled: Map<string, VariantOverlay>,
  variantIds: string[],
): Promise<B2BridgeProductPricing> {
  if (variantIds.length === 0) {
    return { status: "none" };
  }
  const priced = await fetchCartPricing(env, {
    domain: env.PUBLIC_STORE_DOMAIN,
    customerId,
    lines: variantIds.map((variantId) => ({ variantId, quantity: 1 })),
    market,
    ...(companyLocationId ? { companyLocationId } : {}),
  });
  if (priced.kind !== "ok") {
    console.warn(
      "[B2Bridge] product cart-pricing failed:",
      priced.failure.status,
      priced.failure.code,
    );
    return { status: "unavailable" };
  }
  const hasRule = new Set(
    priced.data.lines
      .filter((line) => line.hasRule)
      .map((line) => normId(line.variantId)),
  );
  const covered = new Map(
    [...ruled].filter(
      ([variantId]) => variantIds.includes(variantId) && hasRule.has(variantId),
    ),
  );
  const localized = localizeOverlays(covered, priced.data);
  const listed = listPriceOverlays(
    variantIds.filter((variantId) => !covered.has(variantId)),
    priced.data,
  );
  if (!(localized && listed)) {
    return { status: "unavailable" };
  }
  return { status: "priced", overlays: new Map([...listed, ...localized]) };
}

export async function loader(args: LoaderFunctionArgs) {
  const { request, context, params } = args;
  const { productHandle: handle } = params;

  invariant(handle, "Missing productHandle param, check route filename");

  const { storefront, weaverse, customerAccount } = context;

  let buyer: Awaited<ReturnType<typeof customerAccount.getBuyer>> | null = null;
  const isLoggedIn = await customerAccount.isLoggedIn();
  if (isLoggedIn) {
    try {
      buyer = await customerAccount.getBuyer();
    } catch (err) {
      console.warn("[B2B] getBuyer failed:", (err as Error)?.message);
    }
  }
  let buyerVariables =
    buyer?.companyLocationId && buyer?.customerAccessToken
      ? {
          buyer,
        }
      : {};

  const selectedOptions = getSelectedProductOptions(request);

  const [{ shop, product }, weaverseData, pricedOrNone] = await Promise.all([
    storefront
      .graphql(PRODUCT_QUERY, {
        variables: {
          handle,
          ...buyerVariables,
          selectedOptions,
        },
        cache: CACHE_DEFAULT,
      })
      .then(unwrapStorefront),
    weaverse.loadPage({ type: "PRODUCT", handle }),
    loadB2BridgePricing(context, isLoggedIn, buyer?.companyLocationId),
    // Add other queries here, so that they are loaded in parallel
  ]);

  if (!product?.id) {
    throw new Response("product", { status: 404 });
  }
  redirectIfHandleIsLocalized(request, { handle, data: product });

  const b2bridgePricing: B2BridgeProductPricing =
    pricedOrNone.status === "b2b"
      ? await loadMarketPrices(
          context.env,
          pricedOrNone.listPricing,
          pricedOrNone.ruled,
          product.variants.nodes.map((variant) => normId(variant.id)),
        )
      : pricedOrNone;

  // B2Bridge prices are written onto the Shopify variants rather than passed
  // down as separate props, because no section receives props — each one
  // re-reads this loader and takes `variant.price` straight off the object.
  if (b2bridgePricing.status === "priced") {
    const applied = applyOverlays(product, b2bridgePricing.overlays);
    const prices = product.variants.nodes.map((variant) =>
      Number(variant.price.amount),
    );
    if (prices.length && prices.every(Number.isFinite)) {
      const currencyCode = product.variants.nodes[0].price.currencyCode;
      product.priceRange.minVariantPrice = {
        amount: String(Math.min(...prices)),
        currencyCode,
      };
      product.priceRange.maxVariantPrice = {
        amount: String(Math.max(...prices)),
        currencyCode,
      };
    }
    if (applied === 0) {
      console.warn(
        `[B2Bridge] rule matched the buyer but priced no variant of "${handle}"`,
      );
    } else if (process.env.NODE_ENV !== "production") {
      // Makes "did it actually fire?" answerable from the dev server output,
      // without having to read prices off the rendered page.
      console.log(
        `[B2Bridge] repriced ${applied} variant node(s) of "${handle}" in ${storefront.locale.country}`,
      );
    }
  }

  if (COMBINED_LISTINGS_CONFIGS.redirectToFirstVariant) {
    redirectIfCombinedListing(request, product);
  }

  // Use Hydrogen/Remix streaming for recommended products
  const recommended = getRecommendedProducts(
    storefront,
    product.id,
    buyerVariables,
  );

  return {
    shop,
    product,
    weaverseData,
    storeDomain: shop.primaryDomain.url,
    // B2Bridge takes this buyer's order, so nothing on the page may offer
    // Shopify's checkout (the Shop Pay button); see `b2bridgeOwnsCheckout`.
    b2bridgeCheckout: b2bridgeOwnsCheckout(
      context.env,
      context.cartOwnership.customerSubject,
    ),
    // B2Bridge prices this buyer but could not be asked: the variants still
    // carry Shopify's prices, which the page must not show as theirs
    // (`useB2BPriceUnavailable`).
    b2bridgePriceUnavailable: b2bridgePricing.status === "unavailable",
    seo: seoPayload.product({ product, url: request.url }),
    recommended,
    selectedOptions,
  };
}

export const meta = ({ matches }: MetaArgs<typeof loader>) => {
  return getSeoMeta(
    ...matches.map((match) => (match.data as any)?.seo).filter(Boolean),
  );
};

export default function Product() {
  const { product } = useLoaderData<typeof loader>();
  const combinedListing = isCombinedListing(product);

  // Optimistically selects a variant with given available variant information
  const selectedVariant = useOptimisticVariant(
    product.selectedOrFirstAvailableVariant,
    getAdjacentAndFirstAvailableVariants(product),
  );

  // Sets the search param to the selected variant without navigation
  // when no search params are set or when variant options don't match
  useEffect(() => {
    if (!selectedVariant?.selectedOptions || combinedListing) {
      return;
    }

    const currentParams = new URLSearchParams(window.location.search);
    let needsUpdate = false;

    // If no search params exist, we need to add them
    if (window.location.search === "") {
      needsUpdate = true;
    } else {
      // Check if any of the selected variant options differ from current params
      for (const option of selectedVariant.selectedOptions) {
        const currentValue = currentParams.get(option.name);
        if (currentValue !== option.value) {
          needsUpdate = true;
          break;
        }
      }
    }

    if (needsUpdate) {
      // Preserve existing non-variant-related params
      const updatedParams = new URLSearchParams(currentParams);

      // Update or add variant option params
      for (const option of selectedVariant.selectedOptions) {
        updatedParams.set(option.name, option.value);
      }

      const newSearch = updatedParams.toString();
      if (newSearch !== window.location.search.slice(1)) {
        window.history.replaceState(
          {},
          "",
          `${location.pathname}?${newSearch}`,
        );
      }
    }
  }, [selectedVariant?.selectedOptions, combinedListing]);

  return (
    <>
      <WeaverseContent />
      {selectedVariant && (
        <ProductView
          products={[
            {
              id: product.id,
              title: product.title,
              // The loader's price: B2Bridge's for a buyer it prices.
              price: selectedVariant.price,
              vendor: product.vendor,
              variantId: selectedVariant.id,
              variantTitle: selectedVariant.title,
              quantity: 1,
              sku: selectedVariant.sku ?? null,
            },
          ]}
        />
      )}
    </>
  );
}
