import { gql, type StorefrontApi } from "@shopify/hydrogen";
import type { ActionFunction, ActionFunctionArgs } from "react-router";
import { data } from "react-router";

const CUSTOMER_CREATE = gql(`
  mutation customerCreate($input: CustomerCreateInput!) {
    customerCreate(input: $input) {
      customer {
        firstName
        lastName
        email
        phone
        acceptsMarketing
      }
      customerUserErrors {
        field
        message
        code
      }
    }
  }
`);

export const action: ActionFunction = async ({
  request,
  context,
}: ActionFunctionArgs) => {
  const formData = await request.formData();
  const email = formData.get("email") as string;
  // Read rather than unwrapped: GraphQL errors are answered to the form.
  const { data: result, errors: queryErrors } =
    await context.storefront.graphql(CUSTOMER_CREATE, {
      variables: { input: { email, password: "5hopify" } },
    });
  const customerCreate = result?.customerCreate;

  const customer = customerCreate?.customer;
  const customerUserErrors = customerCreate?.customerUserErrors;

  if (queryErrors?.length) {
    return data(
      {
        errors: queryErrors,
        errorMessage: "Internal server error!",
        ok: false,
      },
      { status: 500 },
    );
  }
  if (customerUserErrors?.length) {
    return data(
      {
        errors: customerUserErrors,
        errorMessage: customerUserErrors?.[0]?.message,
        ok: false,
      },
      { status: 500 },
    );
  }
  if (customer) {
    return data({ customer, ok: true }, { status: 201 });
  }
  return data(
    {
      errorMessage: "Something went wrong! Please try again later.",
      ok: false,
    },
    { status: 500 },
  );
};

export type CustomerApiPlayLoad = {
  ok: boolean;
  customer?:
    | NonNullable<CustomerCreateMutation["customerCreate"]>["customer"]
    | null;
  errors?: any[];
  errorMessage?: string;
};

// Result types of the documents above, as Hydrogen's `gql()` infers them.
export type CustomerCreateMutation = StorefrontApi.ResultOf<
  typeof CUSTOMER_CREATE
>;
