import {
  type WeaverseComponentLoaderArgs,
  createSchema,
  type WeaverseCollection,
  type WeaverseProduct,
} from "@weaverse/hydrogen/react-router";
import type {
  CollectionProductsQuery,
  FeaturedProductsQuery,
  ProductsByIdsQuery,
} from "storefront-api.generated";
import type { SectionProps } from "~/components/section";
import { layoutInputs, Section } from "~/components/section";
import { PRODUCT_CARD_FRAGMENT } from "~/graphql/fragments";
import { maybeFilterOutCombinedListingsQuery } from "~/utils/combined-listings";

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

const FEATURED_PRODUCTS_QUERY = `#graphql
  query featuredProducts($buyer: BuyerInput, $country: CountryCode, $language: LanguageCode, $query: String)
  @inContext(buyer: $buyer, country: $country, language: $language) {
    products(first: 16, query: $query) {
      nodes {
        ...ProductCard
      }
    }
  }
  ${PRODUCT_CARD_FRAGMENT}
`;

const COLLECTION_PRODUCTS_QUERY = `#graphql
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
  ${PRODUCT_CARD_FRAGMENT}
`;

const PRODUCTS_BY_IDS_QUERY = `#graphql
  query productsByIds($buyer: BuyerInput, $country: CountryCode, $language: LanguageCode, $ids: [ID!]!)
  @inContext(buyer: $buyer, country: $country, language: $language) {
    nodes(ids: $ids) {
      ... on Product {
        ...ProductCard
      }
    }
  }
  ${PRODUCT_CARD_FRAGMENT}
`;

export type FeaturedProductsLoaderData = Awaited<ReturnType<typeof loader>>;

export const loader = async (
  args: WeaverseComponentLoaderArgs<FeaturedProductsData>,
) => {
  const { data, weaverse } = args;
  const { language, country } = weaverse.storefront.i18n;
  const { selectionMethod = "manual", collection, products } = data;

  const buyer = await weaverse.customerAccount?.getBuyer();
  const buyerVariables = buyer ? { buyer } : {};

  if (selectionMethod === "collection" && collection?.handle) {
    const result = await weaverse.storefront.query<CollectionProductsQuery>(
      COLLECTION_PRODUCTS_QUERY,
      {
        variables: {
          country,
          language,
          handle: collection.handle,
          ...buyerVariables,
        },
      },
    );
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
    const { nodes } = await weaverse.storefront.query<ProductsByIdsQuery>(
      PRODUCTS_BY_IDS_QUERY,
      {
        variables: {
          country,
          language,
          ids,
          ...buyerVariables,
        },
      },
    );
    return {
      products: {
        nodes: nodes.filter(Boolean),
      },
    };
  }

  if (selectionMethod === "auto") {
    return await weaverse.storefront.query<FeaturedProductsQuery>(
      FEATURED_PRODUCTS_QUERY,
      {
        variables: {
          country,
          language,
          query: maybeFilterOutCombinedListingsQuery,
          ...buyerVariables,
        },
      },
    );
  }

  // Nothing picked yet: let the section render its placeholder cards instead
  // of falling back to real store products.
  return { products: { nodes: [] } };
};

export const schema = createSchema({
  type: "featured-products",
  title: "Featured products",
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
