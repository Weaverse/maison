import { gql, type StorefrontApi } from "@shopify/hydrogen";
import { data, type LoaderFunctionArgs } from "react-router";
import invariant from "tiny-invariant";
import { PRODUCT_CARD_FRAGMENT } from "~/graphql/fragments";
import { maybeFilterOutCombinedListingsQuery } from "~/utils/combined-listings";

import { CACHE_DEFAULT } from "~/utils/cache";
import { unwrapStorefront } from "~/utils/storefront";
export async function loader({
  context: { storefront, customerAccount },
}: LoaderFunctionArgs) {
  const buyer = await customerAccount.getBuyer();
  const buyerVariables =
    buyer?.companyLocationId && buyer?.customerAccessToken
      ? {
          buyer,
        }
      : {};

  return data(await getFeaturedData(storefront, { ...buyerVariables }));
}

export async function getFeaturedData(
  storefront: LoaderFunctionArgs["context"]["storefront"],
  variables: { pageBy?: number; buyer?: any } = {},
) {
  const featuredItemsData = await storefront
    .graphql(FEATURED_ITEMS_QUERY, {
      variables: {
        pageBy: 12,
        query: maybeFilterOutCombinedListingsQuery,
        ...variables,
      },
      cache: CACHE_DEFAULT,
    })
    .then(unwrapStorefront);

  invariant(
    featuredItemsData,
    "No featured items data returned from Shopify API",
  );

  return featuredItemsData;
}

export type FeaturedData = Awaited<ReturnType<typeof getFeaturedData>>;

const FEATURED_ITEMS_QUERY = gql(
  `
  query featuredItems(
    $buyer: BuyerInput
    $country: CountryCode
    $language: LanguageCode
    $pageBy: Int = 12
    $query: String
  ) @inContext(buyer: $buyer, country: $country, language: $language) {
    featuredProducts: products(first: $pageBy, sortKey: BEST_SELLING, query: $query) {
      nodes {
        ...ProductCard
      }
    }
  }
`,
  [PRODUCT_CARD_FRAGMENT],
);

// Result types of the documents above, as Hydrogen's `gql()` infers them.
export type FeaturedItemsQuery = StorefrontApi.ResultOf<
  typeof FEATURED_ITEMS_QUERY
>;
