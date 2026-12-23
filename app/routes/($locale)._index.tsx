import { gql, type StorefrontApi } from "@shopify/hydrogen";
import {
  getWeaverseSeoMeta,
  type PageType,
} from "@weaverse/hydrogen/react-router";
import type { LoaderFunctionArgs, MetaFunction } from "react-router";
import { CACHE_DEFAULT, routeHeaders } from "~/utils/cache";
import { seoPayload } from "~/utils/seo.server";
import { validateWeaverseData, WeaverseContent } from "~/weaverse";

import { unwrapStorefront } from "~/utils/storefront";
import { type SeoConfig, getSeoMeta } from "~/utils/seo-meta";
export const headers = routeHeaders;

export async function loader(args: LoaderFunctionArgs) {
  const { params, context } = args;
  const { pathPrefix } = context.storefront.locale;
  const locale = pathPrefix.slice(1);
  let type: PageType = "INDEX";

  if (params.locale && params.locale.toLowerCase() !== locale) {
    // Update for Weaverse: if it not locale, it probably is a custom page handle
    type = "CUSTOM";
  }

  // Load async data in parallel for better performance
  const [weaverseData, { shop }] = await Promise.all([
    context.weaverse.loadPage({ type }),
    context.storefront
      .graphql(SHOP_QUERY, { cache: CACHE_DEFAULT })
      .then(unwrapStorefront),
  ]);

  // INDEX uses the code-defined homepage SEO, built from the shop's name and
  // description; CUSTOM pages (root-level Weaverse handles served by this
  // route) get their SEO from Weaverse via getWeaverseSeoMeta in the meta
  // export below.
  const seo = type === "INDEX" ? seoPayload.home({ shop }) : null;

  // Check weaverseData after parallel loading
  validateWeaverseData(weaverseData);

  return {
    shop,
    weaverseData,
    seo,
  };
}

export const meta: MetaFunction<typeof loader> = ({ data, matches }) => {
  // INDEX (real homepage) keeps Shopify SEO only — no Weaverse override.
  // CUSTOM pages served by this route get their SEO from Weaverse.
  if (data?.seo) {
    return getSeoMeta(
      (matches.find((match) => match.id === "root")?.data as any)?.seo,
      data.seo as SeoConfig,
    );
  }
  return getWeaverseSeoMeta(data?.weaverseData);
};
export default function Homepage() {
  return <WeaverseContent />;
}

const SHOP_QUERY = gql(`
  query shop($country: CountryCode, $language: LanguageCode)
  @inContext(country: $country, language: $language) {
    shop {
      name
      description
    }
  }
`);

// Result types of the documents above, as Hydrogen's `gql()` infers them.
export type ShopQuery = StorefrontApi.ResultOf<typeof SHOP_QUERY>;
