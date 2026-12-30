import { gql, type StorefrontApi } from "@shopify/hydrogen";
import {
  type WeaverseComponentLoaderArgs,
  createSchema,
  type WeaverseCollection,
  type WeaverseProduct,
} from "@weaverse/hydrogen/react-router";
import type { SectionProps } from "~/components/section";
import { layoutInputs, Section } from "~/components/section";
import { PRODUCT_CARD_FRAGMENT } from "~/graphql/fragments";
import { maybeFilterOutCombinedListingsQuery } from "~/utils/combined-listings";

import { CACHE_DEFAULT } from "~/utils/cache";
import type { CustomerAccount } from "~/.server/customer-account";
import { hasField, unwrapStorefront } from "~/utils/storefront";
interface FeaturedProductsData {
  selectionMethod: "auto" | "collection" | "manual";
  collection?: WeaverseCollection;
  products?: WeaverseProduct[];
}

interface FeaturedProductsProps
  extends SectionProps<FeaturedProductsLoaderData>, FeaturedProductsData {
  ref: React.Ref<HTMLElement>;
}

export default function FeaturedProducts(props: FeaturedProductsProps) {
  const {
    ref,
    loaderData: _loaderData,
    children,
    selectionMethod: _selectionMethod,
    collection: _collection,
    products: _products,
    ...rest
  } = props;
  return (
    <Section ref={ref} {...rest} overflow="unset">
      {children}
    </Section>
  );
}

const FEATURED_PRODUCTS_QUERY = gql(
  `
  query featuredProducts($buyer: BuyerInput, $country: CountryCode, $language: LanguageCode, $query: String)
  @inContext(buyer: $buyer, country: $country, language: $language) {
    products(first: 16, query: $query) {
      nodes {
        ...ProductCard
      }
    }
  }
`,
  [PRODUCT_CARD_FRAGMENT],
);

const COLLECTION_PRODUCTS_QUERY = gql(
  `
  query collectionProducts($buyer: BuyerInput, $country: CountryCode, $language: LanguageCode, $handle: String!)
  @inContext(buyer: $buyer, country: $country, language: $language) {
    collection(handle: $handle) {
      products(first: 16) {
        nodes {
          ...ProductCard
        }
      }
    }
  }
`,
  [PRODUCT_CARD_FRAGMENT],
);

const PRODUCTS_BY_IDS_QUERY = gql(
  `
  query productsByIds($buyer: BuyerInput, $country: CountryCode, $language: LanguageCode, $ids: [ID!]!)
  @inContext(buyer: $buyer, country: $country, language: $language) {
    nodes(ids: $ids) {
      ... on Product {
        ...ProductCard
      }
    }
  }
`,
  [PRODUCT_CARD_FRAGMENT],
);

export type FeaturedProductsLoaderData = Awaited<ReturnType<typeof loader>>;

export const loader = async (
  args: WeaverseComponentLoaderArgs<FeaturedProductsData>,
) => {
  const { data, weaverse } = args;
  const { selectionMethod = "manual", collection, products } = data;

  // The theme's own client, handed to `WeaverseClient` in `.server/context`;
  // Weaverse types it as `unknown`.
  const customerAccount = weaverse.customerAccount as
    | CustomerAccount
    | undefined;
  const buyer = await customerAccount?.getBuyer();
  const buyerVariables = buyer ? { buyer } : {};

  if (selectionMethod === "collection" && collection?.handle) {
    const result = await weaverse.storefront
      .graphql(COLLECTION_PRODUCTS_QUERY, {
        variables: {
          handle: collection.handle,
          ...buyerVariables,
        },
        cache: CACHE_DEFAULT,
      })
      .then(unwrapStorefront);
    return {
      products: {
        nodes: result.collection?.products.nodes || [],
      },
    };
  }

  if (selectionMethod === "manual" && products?.length) {
    const ids = products.map(
      (product) => `gid://shopify/Product/${product.id}`,
    );
    const { nodes } = await weaverse.storefront
      .graphql(PRODUCTS_BY_IDS_QUERY, {
        variables: {
          ids,
          ...buyerVariables,
        },
        cache: CACHE_DEFAULT,
      })
      .then(unwrapStorefront);
    return {
      products: {
        // `nodes(ids:)` answers with any node type; keep the products.
        nodes: nodes.filter((node) => hasField(node, "handle")),
      },
    };
  }

  if (selectionMethod === "auto") {
    return await weaverse.storefront
      .graphql(FEATURED_PRODUCTS_QUERY, {
        variables: {
          query: maybeFilterOutCombinedListingsQuery,
          ...buyerVariables,
        },
        cache: CACHE_DEFAULT,
      })
      .then(unwrapStorefront);
  }

  // Nothing picked yet: let the section render its placeholder cards instead
  // of falling back to real store products.
  return { products: { nodes: [] } };
};

export const schema = createSchema({
  type: "featured-products",
  title: "Featured products",
  previewImage:
    "https://cdn.shopify.com/s/files/1/0762/8642/7358/files/maison-featured-products.v1.webp?v=1798428497",
  childTypes: [
    "featured-products--header",
    "featured-products-items",
    "heading",
    "subheading",
    "paragraph",
  ],
  settings: [
    {
      group: "Product selection",
      inputs: [
        {
          type: "select",
          name: "selectionMethod",
          label: "Source",
          configs: {
            options: [
              { value: "auto", label: "Auto (best selling)" },
              { value: "collection", label: "From a collection" },
              { value: "manual", label: "Manual selection" },
            ],
          },
          defaultValue: "manual",
        },
        {
          type: "collection",
          name: "collection",
          label: "Select collection",
          condition: (data: FeaturedProductsData) =>
            data.selectionMethod === "collection",
        },
        {
          type: "product-list",
          name: "products",
          label: "Select products",
          condition: (data: FeaturedProductsData) =>
            data.selectionMethod === "manual",
        },
      ],
    },
    {
      group: "Layout",
      inputs: layoutInputs.filter((i) => i.name !== "borderRadius"),
    },
  ],
  presets: {
    gap: 32,
    selectionMethod: "manual",
    children: [
      {
        type: "featured-products--header",
        gap: 16,
        children: [
          {
            type: "heading",
            content: "Featured products",
            as: "h4",
            weight: 400,
            alignment: "left",
          },
          {
            type: "view-all-button",
            text: "View all",
            link: "/products",
            showButton: true,
          },
        ],
      },
      { type: "featured-products-items" },
    ],
  },
});

// Result types of the documents above, as Hydrogen's `gql()` infers them.
export type CollectionProductsQuery = StorefrontApi.ResultOf<
  typeof COLLECTION_PRODUCTS_QUERY
>;
export type FeaturedProductsQuery = StorefrontApi.ResultOf<
  typeof FEATURED_PRODUCTS_QUERY
>;
export type ProductsByIdsQuery = StorefrontApi.ResultOf<
  typeof PRODUCTS_BY_IDS_QUERY
>;
