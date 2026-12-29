import { gql, type StorefrontApi } from "@shopify/hydrogen";
import {
  type WeaverseComponentLoaderArgs,
  createSchema,
  type WeaverseCollection,
} from "@weaverse/hydrogen/react-router";
import { backgroundInputs } from "~/components/background-image";
import type { SectionProps } from "~/components/section";
import { layoutInputs, Section } from "~/components/section";
import { useAnimation } from "~/hooks/use-animation";
import { COLLECTION_PRODUCT_COUNT_LIMIT } from "~/utils/const";

import { CACHE_DEFAULT } from "~/utils/cache";
import { hasField, unwrapStorefront } from "~/utils/storefront";
interface FeaturedCollectionsData {
  collections: WeaverseCollection[];
  collectionsToShow: number;
}

interface FeaturedCollectionsProps
  extends SectionProps<FeaturedCollectionsLoaderData>, FeaturedCollectionsData {
  ref: React.Ref<HTMLElement>;
}

export default function FeaturedCollections(props: FeaturedCollectionsProps) {
  const {
    ref,
    children,
    loaderData: _loaderData,
    collections: _collections,
    collectionsToShow: _collectionsToShow,
    ...rest
  } = props;
  const [scope] = useAnimation(ref);
  return (
    <Section ref={scope} {...rest}>
      {children}
    </Section>
  );
}

const COLLECTIONS_QUERY = gql(`
  query collectionsByIds(
    $country: CountryCode
    $language: LanguageCode
    $ids: [ID!]!
    $productCountLimit: Int
  )
  @inContext(country: $country, language: $language) {
    nodes(ids: $ids) {
      ... on Collection {
        id
        title
        handle
        onlineStoreUrl
        description
        image {
          id
          altText
          width
          height
          url
        }
        products(first: $productCountLimit) {
          nodes { id }
          pageInfo { hasNextPage }
        }
      }
    }
  }
`);

export type FeaturedCollectionsLoaderData = Awaited<ReturnType<typeof loader>>;

export const loader = async ({
  data,
  weaverse,
}: WeaverseComponentLoaderArgs<FeaturedCollectionsData>) => {
  const ids = data.collections?.map(
    (collection) => `gid://shopify/Collection/${collection.id}`,
  );
  if (ids?.length) {
    const { nodes } = await weaverse.storefront
      .graphql(COLLECTIONS_QUERY, {
        variables: {
          ids,
          productCountLimit: COLLECTION_PRODUCT_COUNT_LIMIT,
        },
        cache: CACHE_DEFAULT,
      })
      .then(unwrapStorefront);
    // `nodes(ids:)` answers with any node type; keep the collections.
    return nodes.filter((node) => hasField(node, "products"));
  }
  return [];
};

export const schema = createSchema({
  type: "featured-collections",
  title: "Featured collections",
  previewImage:
    "https://cdn.shopify.com/s/files/1/0762/8642/7358/files/maison-featured-collections.v1.webp?v=1798428497",
  childTypes: ["featured-collections--header", "featured-collections--items"],
  settings: [
    {
      group: "Featured collections",
      inputs: [
        {
          type: "collection-list",
          name: "collections",
          label: "Select collections",
          shouldRevalidate: true,
        },
        {
          type: "range",
          name: "collectionsToShow",
          label: "Collections to show",
          defaultValue: 10,
          configs: { min: 1, max: 12, step: 1 },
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
        type: "featured-collections--header",
        gap: 16,
        children: [
          {
            type: "heading",
            content: "Collections",
            as: "h4",
            weight: 400,
            alignment: "left",
          },
          {
            type: "view-all-button",
            text: "VIEW ALL",
            link: "/collections",
            showButton: true,
          },
        ],
      },
      {
        type: "featured-collections--items",
        mobileGridSize: "2",
        desktopGridSize: "5",
        gap: 16,
        imageAspectRatio: "1/1",
        imageBorderRadius: 4,
        showProductCount: true,
        cardBackgroundColor: "#DBD7D1",
        cardPadding: 12,
        cardBorderRadius: 4,
      },
    ],
  },
});

// Result types of the documents above, as Hydrogen's `gql()` infers them.
export type CollectionsByIdsQuery = StorefrontApi.ResultOf<
  typeof COLLECTIONS_QUERY
>;
