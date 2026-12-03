import { gql } from "@shopify/hydrogen/customer-account";

/** The geographic market for the selected B2B company location. */
export const COMPANY_LOCATION_MARKET_QUERY = gql(`
  query CompanyLocationMarket($id: ID!) {
    companyLocation(id: $id) {
      id
      market {
        id
      }
      shippingAddress {
        countryCode
      }
    }
  }
`);
