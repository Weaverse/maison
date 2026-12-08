import { gql } from "@shopify/hydrogen/customer-account";
// NOTE: https://shopify.dev/docs/api/customer/latest/mutations/subscriptionContractCancel

export const SUBSCRIPTION_CANCEL_MUTATION = gql(
  `
  mutation subscriptionContractCancel($subscriptionContractId: ID!) {
    subscriptionContractCancel(subscriptionContractId: $subscriptionContractId) {
      contract {
        id
      }
      userErrors {
        field
        message
      }
    }
  }
`,
);
