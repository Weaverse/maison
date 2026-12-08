import { gql, type StorefrontApi } from "@shopify/hydrogen";
import {
  MEDIA_FRAGMENT,
  PRODUCT_OPTION_FRAGMENT,
  SELLING_PLAN_GROUP_FRAGMENT,
} from "~/graphql/fragments";

export const PRODUCT_QUERY = gql(
  `
  query product(
    $buyer: BuyerInput
    $country: CountryCode
    $language: LanguageCode
    $handle: String!
    $selectedOptions: [SelectedOptionInput!]!
  ) @inContext(buyer: $buyer, country: $country, language: $language) {
    product(handle: $handle) {
      id
      title
      vendor
      handle
      publishedAt
      descriptionHtml
      description
      summary: description(truncateAt: 200)
      encodedVariantExistence
      encodedVariantAvailability
      tags
      featuredImage {
        id
        url
        altText
        width
        height
      }
      collections(first: 1) {
        nodes {
          title
        }
      }
      priceRange {
        minVariantPrice {
          amount
          currencyCode
        }
        maxVariantPrice {
          amount
          currencyCode
        }
      }
      badges: metafields(identifiers: [
        { namespace: "custom", key: "best_seller" }
      ]) {
        key
        namespace
        value
      }
      options {
        ...ProductOption
      }
      selectedOrFirstAvailableVariant(selectedOptions: $selectedOptions, ignoreUnknownOptions: true, caseInsensitiveMatch: true) {
        ...ProductVariant
      }
      adjacentVariants(selectedOptions: $selectedOptions) {
        ...ProductVariant
      }
      variants(first: 250) {
        nodes {
          ...ProductVariant
        }
      }
      # Check if the product is a bundle
      isBundle: selectedOrFirstAvailableVariant(ignoreUnknownOptions: true, selectedOptions: { name: "", value: ""}) {
        ...on ProductVariant {
          requiresComponents
          components(first: 100) {
             nodes {
                productVariant {
                  ...ProductVariant
                }
                quantity
             }
          }
          groupedBy(first: 100) {
            nodes {
                id
              }
            }
          }
      }
      media(first: 50) {
        nodes {
          ...Media
        }
      }
      sellingPlanGroups(first: 5) {
        nodes {
          ...SellingPlanGroup
        }
      }
      seo {
        description
        title
      }
    }
    shop {
      name
      primaryDomain {
        url
      }
      shippingPolicy {
        body
        handle
      }
      refundPolicy {
        body
        handle
      }
    }
  }
`,
  [MEDIA_FRAGMENT, PRODUCT_OPTION_FRAGMENT, SELLING_PLAN_GROUP_FRAGMENT],
);

/**
 * The market the current locale resolves to.
 *
 * B2Bridge needs the market GID to apply a rule's market restrictions, and
 * rejects `market` without one (`INVALID_REQUEST: market must be { id,
 * countryCode }`). Nothing else in the storefront needed the id, so it is not
 * carried on `storefront.locale` and has to be asked for.
 *
 * `Localization.market` is deprecated, and Storefront API 2026-10 has no
 * replacement; Shopify points to market metafields instead. Until B2Bridge
 * moves, the warning is allowed in `scripts/gql-check.mjs`. Shopify also
 * notes the market it returns can be the wrong one to pick rules by when
 * markets overlap (a parent and a child market both covering the buyer), so
 * a rule restricted to the other one may not apply.
 */
export const MARKET_QUERY = gql(`
  query Market($country: CountryCode, $language: LanguageCode)
  @inContext(country: $country, language: $language) {
    localization {
      market {
        id
      }
      country {
        isoCode
      }
    }
  }
`);

/**
 * The country Shopify localizes a given country to: itself, or the backup
 * region's when no market sells there.
 *
 * Not `$country`: Hydrogen's Storefront client fills a `$country: CountryCode`
 * variable from the request's locale and overwrites the caller's value
 * (`buildVariables` in `@shopify/hydrogen/client`), so a Vietnam location on
 * the unprefixed page was looked up as Canada.
 */
export const COUNTRY_LOCALIZATION_QUERY = gql(`
  query CountryLocalization($marketCountry: CountryCode!)
  @inContext(country: $marketCountry) {
    localization {
      country {
        isoCode
      }
    }
  }
`);

// Result types of the documents above, as Hydrogen's `gql()` infers them.
export type ProductQuery = StorefrontApi.ResultOf<typeof PRODUCT_QUERY>;
