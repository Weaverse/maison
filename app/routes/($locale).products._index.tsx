import { gql, type StorefrontApi } from "@shopify/hydrogen";
import type { LoaderFunctionArgs, MetaFunction } from "react-router";
import invariant from "tiny-invariant";
import { PRODUCT_CARD_FRAGMENT } from "~/graphql/fragments";
import { CACHE_DEFAULT, routeHeaders } from "~/utils/cache";
import { maybeFilterOutCombinedListingsQuery } from "~/utils/combined-listings";
import { PAGINATION_SIZE } from "~/utils/const";
import { seoPayload } from "~/utils/seo.server";
import { WeaverseContent } from "~/weaverse";

import { unwrapStorefront } from "~/utils/storefront";
import { type SeoConfig, getSeoMeta } from "~/utils/seo-meta";
import { getPaginationVariables } from "~/utils/pagination";
export const headers = routeHeaders;

export async function loader({
  request,
  context: { storefront, weaverse, customerAccount },
}: LoaderFunctionArgs) {
  const variables = getPaginationVariables(request, {
    pageBy: PAGINATION_SIZE,
  });

  const buyer = await customerAccount.getBuyer();
  const buyerVariables =
    buyer?.companyLocationId && buyer?.customerAccessToken
      ? {
          buyer,
        }
      : {};

  // Load products data and weaverseData in parallel
  const [data, weaverseData] = await Promise.all([
    storefront
      .graphql(ALL_PRODUCTS_QUERY, {
        variables: {
          ...variables,
          ...buyerVariables,
          query: maybeFilterOutCombinedListingsQuery,
        },
        cache: CACHE_DEFAULT,
      })
      .then(unwrapStorefront),
    weaverse.loadPage({ type: "ALL_PRODUCTS" }),
  ]);

  invariant(data, "No data returned from Shopify API");

  const seo = seoPayload.collection({
    url: request.url,
    collection: {
      id: "all-products",
      title: "All Products",
      handle: "products",
      descriptionHtml: "All the store products",
      description: "All the store products",
      seo: {
        title: "All Products",
        description: "All the store products",
      },
      metafields: [],
      products: data.products,
      updatedAt: "",
    },
  });

  return {
    products: data.products,
    seo,
    weaverseData,
  };
}

export const meta: MetaFunction<typeof loader> = ({ data }) => {
  return getSeoMeta(data.seo as SeoConfig);
};
export default function AllProducts() {
  return <WeaverseContent />;
}

const ALL_PRODUCTS_QUERY = gql(
  `
  query allProducts(
    $buyer: BuyerInput
    $country: CountryCode
    $language: LanguageCode
    $first: Int
    $last: Int
    $startCursor: String
    $endCursor: String
    $query: String
  ) @inContext(buyer: $buyer, country: $country, language: $language) {
    products(first: $first, last: $last, before: $startCursor, after: $endCursor, query: $query) {
      nodes {
        ...ProductCard
      }
      pageInfo {
        hasPreviousPage
        hasNextPage
        startCursor
        endCursor
      }
    }
  }
`,
  [PRODUCT_CARD_FRAGMENT],
);

// Result types of the documents above, as Hydrogen's `gql()` infers them.
export type AllProductsQuery = StorefrontApi.ResultOf<
  typeof ALL_PRODUCTS_QUERY
>;
