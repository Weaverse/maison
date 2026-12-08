import { gql, type StorefrontApi } from "@shopify/hydrogen";
import type { RouteLoaderArgs } from "@weaverse/hydrogen/react-router";
import type { MetaFunction } from "react-router";
import invariant from "tiny-invariant";

import { CACHE_DEFAULT, routeHeaders } from "~/utils/cache";
import { redirectIfHandleIsLocalized } from "~/utils/redirect";
import { seoPayload } from "~/utils/seo.server";
import { WeaverseContent } from "~/weaverse";

import { unwrapStorefront } from "~/utils/storefront";
import { type SeoConfig, getSeoMeta } from "~/utils/seo-meta";
export const headers = routeHeaders;

export async function loader({ request, params, context }: RouteLoaderArgs) {
  invariant(params.pageHandle, "Missing page handle");
  const { storefront } = context.weaverse;

  // Load page data and weaverseData in parallel
  const [{ page }, weaverseData] = await Promise.all([
    storefront
      .graphql(PAGE_QUERY, {
        variables: {
          handle: params.pageHandle,
        },
        cache: CACHE_DEFAULT,
      })
      .then(unwrapStorefront),
    context.weaverse.loadPage({
      type: "PAGE",
      handle: params.pageHandle,
    }),
  ]);

  if (!page) {
    throw new Response("page", { status: 404 });
  }
  redirectIfHandleIsLocalized(request, {
    handle: params.pageHandle,
    data: page,
  });

  const seo = seoPayload.page({ page, url: request.url });

  return {
    page,
    seo,
    weaverseData,
  };
}

export const meta: MetaFunction<typeof loader> = ({ data, matches }) => {
  return getSeoMeta(
    (matches.find((match) => match.id === "root")?.data as any)?.seo,
    data?.seo as SeoConfig,
  );
};

export default function Page() {
  return <WeaverseContent />;
}

const PAGE_QUERY = gql(`
  query PageDetails(
    $country: CountryCode
    $language: LanguageCode
    $handle: String!
  ) @inContext(country: $country, language: $language) {
    page(handle: $handle) {
      id
      title
      handle
      body
      seo {
        description
        title
      }
    }
  }
`);

// Result types of the documents above, as Hydrogen's `gql()` infers them.
export type PageDetailsQuery = StorefrontApi.ResultOf<typeof PAGE_QUERY>;
