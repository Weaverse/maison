import { gql } from "@shopify/hydrogen";
import {
  type WeaverseComponentLoaderArgs,
  createSchema,
  type WeaverseBlog,
} from "@weaverse/hydrogen/react-router";
import { backgroundInputs } from "~/components/background-image";
import type { SectionProps } from "~/components/section";
import { layoutInputs, Section } from "~/components/section";

import { CACHE_DEFAULT } from "~/utils/cache";
import { unwrapStorefront } from "~/utils/storefront";
interface ArticlesData {
  blog?: WeaverseBlog;
  articlesToShow: number;
}

interface ArticlesProps extends SectionProps<ArticlesLoaderData>, ArticlesData {
  ref: React.Ref<HTMLElement>;
}

export default function Articles(props: ArticlesProps) {
  const {
    ref,
    children,
    loaderData: _loaderData,
    blog: _blog,
    articlesToShow: _articlesToShow,
    ...rest
  } = props;
  return (
    <Section ref={ref} {...rest}>
      {children}
    </Section>
  );
}

const BLOG_QUERY = gql(`
query BlogSingle(
    $country: CountryCode
    $language: LanguageCode
    $blogHandle: String!
  ) @inContext(country: $country, language: $language) {
    blog(handle: $blogHandle) {
      articles(first: 8) {
        nodes {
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
          blog {
            handle
          }
        }
      }
    }
  }
`);

export type ArticlesLoaderData = Awaited<ReturnType<typeof loader>>;

export const loader = async (
  args: WeaverseComponentLoaderArgs<ArticlesData>,
) => {
  let { weaverse, data } = args;
  let { storefront } = weaverse;
  if (data.blog?.handle) {
    const res = await storefront
      .graphql(BLOG_QUERY, {
        variables: {
          blogHandle: data.blog.handle,
        },
        cache: CACHE_DEFAULT,
      })
      .then(unwrapStorefront);

    return {
      articles: res?.blog?.articles?.nodes ?? [],
      blogHandle: data.blog.handle,
    };
  }
  return null;
};

export const schema = createSchema({
  type: "articles",
  title: "Articles",
  previewImage:
    "https://cdn.shopify.com/s/files/1/0762/8642/7358/files/maison-articles.v1.webp?v=1798428497",
  childTypes: ["articles--header", "articles--items"],
  settings: [
    {
      group: "Article selection",
      inputs: [
        {
          type: "blog",
          name: "blog",
          label: "Select blog",
          shouldRevalidate: true,
        },
        {
          type: "range",
          name: "articlesToShow",
          label: "Articles to show",
          defaultValue: 4,
          configs: {
            min: 1,
            max: 12,
            step: 1,
          },
        },
      ],
    },
    {
      group: "Layout",
      inputs: [...layoutInputs.filter((i) => i.name !== "borderRadius")],
    },
    {
      group: "Background",
      inputs: [
        ...backgroundInputs.filter(
          (inp) =>
            inp.name !== "backgroundImage" &&
            inp.name !== "backgroundFit" &&
            inp.name !== "backgroundPosition",
        ),
      ],
    },
  ],
  presets: {
    gap: 60,
    children: [
      {
        type: "articles--header",
        gap: 16,
        children: [
          {
            type: "heading",
            content: "Articles",
            as: "h4",
            weight: 400,
            alignment: "left",
          },
          {
            type: "view-all-button",
            text: "VIEW ALL",
            link: "/blogs",
            showButton: true,
          },
        ],
      },
      {
        type: "articles--items",
        gap: 16,
        mobileGridSize: "2",
        desktopGridSize: "4",
        imageAspectRatio: "1/1",
        showAuthor: true,
        showDate: true,
        imageBorderRadius: 16,
      },
    ],
  },
});
