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

export async function loader(args: RouteLoaderArgs) {
  const { request, params, context } = args;
  const { storefront } = context.weaverse;
  const { language, country } = storefront.locale;

  invariant(params.blogHandle, "Missing blog handle");
  invariant(params.articleHandle, "Missing article handle");

  const { blogHandle, articleHandle } = params;

  // Load blog data and weaverseData in parallel
  const [{ blog }, weaverseData] = await Promise.all([
    storefront
      .graphql(ARTICLE_QUERY, {
        variables: {
          blogHandle,
          articleHandle,
        },
        cache: CACHE_DEFAULT,
      })
      .then(unwrapStorefront),
    context.weaverse.loadPage({
      type: "ARTICLE",
      handle: articleHandle,
    }),
  ]);

  if (!blog?.articleByHandle) {
    throw new Response("article", { status: 404 });
  }
  redirectIfHandleIsLocalized(
    request,
    {
      handle: articleHandle,
      data: blog.articleByHandle,
    },
    {
      handle: blogHandle,
      data: blog,
    },
  );

  const article = blog.articleByHandle;
  const relatedArticles = blog.articles.nodes.filter(
    (art) => art?.handle !== articleHandle,
  );

  const formattedDate = new Intl.DateTimeFormat(`${language}-${country}`, {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(article?.publishedAt));

  const seo = seoPayload.article({ article, url: request.url });

  return {
    article,
    blog: {
      handle: blogHandle,
    },
    relatedArticles,
    formattedDate,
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

export default function Article() {
  return <WeaverseContent />;
}

const ARTICLE_QUERY = gql(`
  query article(
    $country: CountryCode
    $language: LanguageCode
    $blogHandle: String!
    $articleHandle: String!
  ) @inContext(country: $country, language: $language) {
    blog(handle: $blogHandle) {
      title
      handle
      articleByHandle(handle: $articleHandle) {
        title
        handle
        contentHtml
        publishedAt
        tags
        author: authorV2 {
          name
        }
        image {
          id
          altText
          url
          width
          height
        }
        seo {
          description
          title
        }
      }
      articles (first: 20) {
        nodes {
            ...Article
        }
      }
    }
  }
  fragment Article on Article {
    author: authorV2 {
      name
    }
    contentHtml
    excerpt
    excerptHtml
    handle
    id
    image {
      id
      altText
      url
      width
      height
    }
    publishedAt
    title
  }
`);

// Result types of the documents above, as Hydrogen's `gql()` infers them.
export type ArticleQuery = StorefrontApi.ResultOf<typeof ARTICLE_QUERY>;
export type ArticleFragment = NonNullable<
  ArticleQuery["blog"]
>["articles"]["nodes"][number];
