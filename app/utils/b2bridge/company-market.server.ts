import type { LoaderFunctionArgs } from "react-router";
import { COMPANY_LOCATION_MARKET_QUERY } from "~/graphql/company-location-market-query.account";

type CustomerAccount = LoaderFunctionArgs["context"]["customerAccount"];

/** The region market and country of the selected Shopify B2B location. */
export async function loadCompanyLocationMarket(
  customerAccount: CustomerAccount,
  companyLocationId: string,
): Promise<{ id: string; countryCode: string } | null> {
  const result = await customerAccount.graphql(COMPANY_LOCATION_MARKET_QUERY, {
    variables: { id: companyLocationId },
  });
  const location = result.data?.companyLocation;
  const id = location?.market?.id;
  const countryCode = location?.shippingAddress?.countryCode;
  return location?.id === companyLocationId && id && countryCode
    ? { id, countryCode }
    : null;
}
