import { gql } from "@shopify/hydrogen/customer-account";
import type { CustomerAccountResultOf } from "~/utils/customer-account";
// NOTE: https://shopify.dev/docs/api/customer/latest/queries/customer

const SUBSCRIPTION_CONTRACT_FRAGMENT = gql(
  `
  fragment SubscriptionContract on SubscriptionContract {
    id
    status
    createdAt
    nextBillingDate
    billingPolicy {
      ...SubscriptionBillingPolicy
    }
    discounts(first: 20) {
      nodes {
        ...SubscriptionDiscountFragment
      }
    }
  }
  fragment SubscriptionBillingPolicy on SubscriptionBillingPolicy {
    interval
    intervalCount {
      count
      precision
    }
  }
  fragment SubscriptionDiscountFragment on SubscriptionDiscount {
    id
    title
    recurringCycleLimit
    value {
      __typename
      ... on SubscriptionDiscountFixedAmountValue {
        amount {
          amount
        }
      }
      ... on SubscriptionDiscountPercentageValue {
        percentage
      }
    }
  }
`,
);

export const SUBSCRIPTIONS_CONTRACTS_QUERY = gql(
  `
  query SubscriptionsContractsQuery {
    customer {
      subscriptionContracts(first: 100) {
        nodes {
          ...SubscriptionContract
          lines(first: 100) {
            nodes {
              name
              id
              image {
                url
                altText
                width
                height
              }
            }
          }
        }
      }
    }
  }

`,
  [SUBSCRIPTION_CONTRACT_FRAGMENT],
);

export type SubscriptionsContractsQueryQuery = CustomerAccountResultOf<
  typeof SUBSCRIPTIONS_CONTRACTS_QUERY
>;
