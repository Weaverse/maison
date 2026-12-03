import { B2BLocationSelector } from "~/components/b2b/b2b-location-selector";
import type { CustomerCompany } from "~/graphql/customer-locations-query.account";
import { CUSTOMER_LOCATIONS_QUERY } from "~/graphql/customer-locations-query.account";
import { effectiveCompanyLocationId } from "~/utils/b2bridge/buyer";
import type { Route } from "./+types/b2blocations";

export async function loader({ context }: Route.LoaderArgs) {
  const { customerAccount } = context;

  // Guard: skip Customer Account API calls entirely for guest sessions.
  // Hydrogen 2026 throws on getBuyer() when OAuth/tunnel isn't set up,
  // which would otherwise crash every page via the global B2B provider fetch.
  const isLoggedIn = await customerAccount.isLoggedIn();
  if (!isLoggedIn) {
    return { company: null, companyLocationId: null, modalOpen: false };
  }

  let buyer: Awaited<ReturnType<typeof customerAccount.getBuyer>> | null = null;
  try {
    buyer = await customerAccount.getBuyer();
  } catch (err) {
    console.warn("[B2B] getBuyer failed:", (err as Error)?.message);
  }

  const chosen = buyer?.companyLocationId || null;
  let companyLocationId = chosen;
  let company: CustomerCompany | null = null;

  // Check if logged in customer is a b2b customer
  if (buyer) {
    try {
      const customer = await customerAccount.graphql(CUSTOMER_LOCATIONS_QUERY);
      company =
        customer?.data?.customer?.companyContacts?.edges?.[0]?.node?.company ||
        null;
    } catch (err) {
      console.warn(
        "[B2B] CUSTOMER_LOCATIONS_QUERY failed:",
        (err as Error)?.message,
      );
    }
  }

  // Until the buyer chooses, they order for their first location (their
  // only one, or the first of several), stored like a choice so the cart's
  // buyer identity and B2Bridge's `companyLocationId` carry the same one
  // (`effectiveCompanyLocationId`). A chosen location that is no longer
  // theirs falls back the same way.
  const locationIds = (company?.locations?.edges ?? []).map(
    (edge) => edge.node.id,
  );
  companyLocationId = effectiveCompanyLocationId(chosen, locationIds);
  if (companyLocationId && companyLocationId !== chosen) {
    // Stored for this customer only (`setCompanyLocationId`).
    customerAccount.setCompanyLocationId(companyLocationId);
  }

  // The selector still opens for a buyer with several locations who has not
  // chosen, the first one preselected; when it shows is a UI decision left
  // for later.
  const modalOpen = Boolean(company) && !chosen && locationIds.length !== 1;

  return { company, companyLocationId, modalOpen };
}

export default function CartRoute() {
  return <B2BLocationSelector />;
}
