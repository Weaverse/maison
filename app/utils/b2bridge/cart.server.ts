import type { CountryCode } from "@shopify/hydrogen/storefront-api-types";
import type { LoaderFunctionArgs } from "react-router";
import { CUSTOMER_LOCATIONS_QUERY } from "~/graphql/customer-locations-query.account";
import { COUNTRY_LOCALIZATION_QUERY, MARKET_QUERY } from "~/graphql/queries";
import { withCartMutationLock, writeCartAttributes } from "./cart-state.server";
import { companyLocationIds, effectiveCompanyLocationId } from "./buyer";
import { customerIdFromGid, devCustomerIdOverride } from "./client.server";
import { findOpenDraftForCart } from "./draft-order.server";
import {
  CHECKOUT_REUSE_MS,
  cartPricingIdentity,
  cartPricingKey,
  fingerprint,
  incrementBreaches,
  mergeLines,
  normId,
  pricingKey,
  type SettlementPlan,
} from "./headless";
import {
  fetchCartPricing,
  fetchCheckout,
  isHeadlessConfigured,
} from "./headless.server";
import type {
  CartLineForPricing,
  CartPricingResponse,
  CheckoutState,
  HeadlessRequest,
} from "./types";

import { Cache } from "@shopify/hydrogen";
import { loadCompanyLocationMarket } from "~/utils/b2bridge/company-market.server";
import { unwrapStorefront } from "~/utils/storefront";
/**
 * Pricing the cart through B2Bridge.
 *
 * Kept apart from `client.server.ts`, which prices the product page from the
 * older Price List API and is free to fall back to Shopify's price. This path
 * decides what the buyer is charged, so every outcome it cannot vouch for ends
 * in `unavailable` and stops checkout.
 */

type Context = LoaderFunctionArgs["context"];

/**
 * The signed-in buyer's bare Shopify customer id, or `null` when there is
 * nobody to price for.
 *
 * Mirrors what `($locale).products.$productHandle.tsx` does for the product
 * page; worth collapsing into one helper once both paths have settled.
 */
/**
 * Three answers, because "nobody to price for" and "could not find out who
 * this is" must not share one.
 *
 * `guest` is a settled fact: there is no signed-in buyer, so B2Bridge has
 * nothing to price and the ordinary storefront is correct. `unknown` is this
 * storefront failing to ask — a Customer Account query that threw, or one that
 * answered without an id. Returning `guest` for that put a signed-in wholesale
 * buyer through Shopify checkout at retail prices, which is the outcome this
 * integration exists to prevent.
 */
type BuyerLookup =
  | { kind: "buyer"; customerId: string; companyLocationId?: string }
  | { kind: "guest" }
  | { kind: "unknown" };

async function resolveBuyerId(context: Context): Promise<BuyerLookup> {
  // A real signed-in buyer always takes precedence over the local dev
  // override. Otherwise an operator testing customer B can send customer A's
  // id to B2Bridge while keeping B's company location in the session.
  let loggedIn = false;
  try {
    loggedIn = await context.customerAccount.isLoggedIn();
  } catch (error) {
    // Even the session check can fail, and a failure here says nothing about
    // whether there is a buyer behind it.
    console.warn("[B2Bridge] session check failed:", (error as Error)?.message);
    const override = devCustomerIdOverride(context.env);
    return override
      ? { kind: "buyer", customerId: override }
      : { kind: "unknown" };
  }
  if (!loggedIn) {
    const override = devCustomerIdOverride(context.env);
    return override
      ? { kind: "buyer", customerId: override }
      : { kind: "guest" };
  }

  try {
    const [result, buyer] = await Promise.all([
      context.customerAccount.graphql(CUSTOMER_LOCATIONS_QUERY),
      context.customerAccount.getBuyer(),
    ]);
    const customerId = customerIdFromGid(result.data?.customer?.id);
    // The location chosen in the selector while it is still theirs, else
    // their first, as `/b2blocations` stores it: a buyer who has not chosen
    // is still priced and invoiced for a location, not as a bare customer.
    const companyLocationId = effectiveCompanyLocationId(
      buyer?.companyLocationId,
      companyLocationIds(result.data?.customer),
    );
    // Signed in, asked, and still no id: an answer this storefront cannot act
    // on is not the same as there being nobody to act for.
    return customerId
      ? {
          kind: "buyer",
          customerId,
          ...(companyLocationId ? { companyLocationId } : {}),
        }
      : { kind: "unknown" };
  } catch (error) {
    console.warn(
      "[B2Bridge] customer lookup failed:",
      (error as Error)?.message,
    );
    return { kind: "unknown" };
  }
}

/**
 * Which market a country is in changes with the Shopify Markets settings, and
 * an hours-long cache kept a country moved back into a market priced as its
 * old backup region (Vietnam as Canada, in CAD) long after the change. Ten
 * seconds, as `loadStoreLocalization` does.
 */
const MARKET_CACHE = Cache({ maxAge: 10, staleWhileRevalidate: 0 });

/**
 * The market the buyer is shopping in.
 *
 * Returns `null` when it cannot be resolved, and the caller then refuses to
 * price rather than sending the request without it. Leaving `market` out does
 * not fail — it tells B2Bridge to skip the market check, which would apply a
 * rule scoped to Canada to a buyer in Vietnam. Silently wrong prices are the
 * one outcome this integration exists to prevent.
 */
export async function loadMarket(
  context: Context,
  companyLocationId?: string,
): Promise<{ id: string; countryCode: string } | null> {
  try {
    if (companyLocationId) {
      // Shopify can resolve the location's shipping country to a backup
      // localization country. B2Bridge's market.countryCode must be that
      // effective country, which is also what Liquid prices against.
      const locationMarket = await loadCompanyLocationMarket(
        context.customerAccount,
        companyLocationId,
      );
      if (!locationMarket) {
        return null;
      }
      const result = await context.storefront
        .graphql(COUNTRY_LOCALIZATION_QUERY, {
          variables: {
            // Shopify's code from the location's own address.
            marketCountry: locationMarket.countryCode as CountryCode,
          },
          cache: MARKET_CACHE,
        })
        .then(unwrapStorefront);
      const countryCode = result?.localization?.country?.isoCode;
      return countryCode ? { id: locationMarket.id, countryCode } : null;
    }

    const result = await context.storefront
      .graphql(MARKET_QUERY, {
        cache: MARKET_CACHE,
      })
      .then(unwrapStorefront);
    const id = result?.localization?.market?.id;
    const countryCode = result?.localization?.country?.isoCode;
    return id && countryCode ? { id, countryCode } : null;
  } catch (error) {
    console.warn("[B2Bridge] market lookup failed:", (error as Error)?.message);
    return null;
  }
}

type Prepared =
  | {
      kind: "ready";
      request: HeadlessRequest;
      /** Bare variant id → the cart line ids merged into it. */
      sources: Map<string, string[]>;
    }
  | { kind: "stop"; reason: "not-applicable" | "unavailable" | "unsupported" };

/**
 * Everything both endpoints need before they can ask B2Bridge anything.
 *
 * Shared so pricing the cart and paying for it cannot drift apart: the same
 * buyer, the same market and the same merged lines go to both, which is what
 * makes the price in the cart the price on the invoice.
 */
async function prepare(
  context: Context,
  cartSnapshot?: Awaited<ReturnType<Context["cart"]["get"]>>,
): Promise<Prepared> {
  const { env } = context;
  if (!isHeadlessConfigured(env)) {
    return { kind: "stop", reason: "not-applicable" };
  }

  const [buyer, cart] = await Promise.all([
    resolveBuyerId(context),
    cartSnapshot === undefined
      ? context.cart.get()
      : Promise.resolve(cartSnapshot),
  ]);

  // Fail closed on `unknown`: the cart must not offer Shopify checkout to a
  // buyer this storefront merely failed to identify.
  if (buyer.kind === "unknown") {
    return { kind: "stop", reason: "unavailable" };
  }
  if (buyer.kind === "guest") {
    return { kind: "stop", reason: "not-applicable" };
  }
  const { customerId, companyLocationId } = buyer;

  // A line can carry more than a variant and a quantity — a selling plan, or
  // attributes holding an engraving or a personalisation — and B2Bridge's
  // request has nowhere to put any of it: the mapping below keeps only
  // `{variantId, quantity}`, and `mergeLines` would fold two lines of the
  // same variant into one whatever distinguished them. Left alone, a draft
  // order would be created for a plain purchase of goods the buyer asked to
  // have engraved, or to subscribe to. Nothing here can price that, so the
  // cart says so rather than quietly selling something else.
  //
  // Safe to refuse on any line attribute because this theme sets none of its
  // own; one that is there was put there deliberately.
  const unsupportedLine = (cart?.lines?.nodes ?? []).some(
    (node) =>
      node.sellingPlanAllocation?.sellingPlan?.id ||
      (node.attributes ?? []).length > 0,
  );
  if (unsupportedLine) {
    return { kind: "stop", reason: "unsupported" };
  }

  const cartLines: CartLineForPricing[] = (cart?.lines?.nodes ?? [])
    .map((node) => ({
      id: node.id,
      variantId: node.merchandise?.id ?? "",
      quantity: node.quantity,
    }))
    .filter((line) => line.variantId);

  if (cartLines.length === 0) {
    return { kind: "stop", reason: "not-applicable" };
  }

  const market = await loadMarket(context, companyLocationId);
  if (!market) {
    return { kind: "stop", reason: "unavailable" };
  }

  const { lines, sources } = mergeLines(cartLines);
  // Merging drops quantities Shopify would not keep anyway. Being left with
  // nothing means there is no cart to price, which is not a failure — sending
  // it would earn an `INVALID_REQUEST` and tell the buyer that wholesale
  // pricing is down when their cart is simply empty.
  if (lines.length === 0) {
    return { kind: "stop", reason: "not-applicable" };
  }

  return {
    kind: "ready",
    sources,
    request: {
      domain: env.PUBLIC_STORE_DOMAIN,
      customerId,
      lines,
      market,
      ...(companyLocationId ? { companyLocationId } : {}),
    },
  };
}

/** Prices whatever is in the buyer's cart right now. */
export async function loadCartPricing(
  context: Context,
  path: string,
): Promise<CartPricingResponse> {
  // Read, never acted on here: a loader that changed the cart would do it on
  // a prefetch too. The cart is settled by `api.b2b-settle`, which this only
  // tells the storefront to call.
  // Any unresolved invoice is worth asking about, not just the newest: the
  // buyer may well pay an earlier one.
  const cart = await context.cart.get();
  const pricedFor = cartPricingKey(cart, cartPricingIdentity(cart, path));
  const pendingDraft = marksFromCart(cart).some(
    (mark) => mark.draftOrderId && Date.now() - mark.at < CHECKOUT_PENDING_MS,
  );

  const prepared = await prepare(context, cart);
  if (prepared.kind === "stop") {
    if (prepared.reason === "not-applicable") {
      return { status: "not-applicable", pendingDraft, pricedFor };
    }
    // `unsupported` is not retryable: asking again changes nothing, only the
    // buyer can, by taking the subscription out.
    return {
      status: "unavailable",
      pricedFor,
      retryable: prepared.reason === "unavailable",
      pendingDraft,
    };
  }
  const { sources } = prepared;

  const result = await fetchCartPricing(context.env, prepared.request);

  if (result.kind === "failed") {
    const { action } = result.failure;
    return {
      status: "unavailable",
      pricedFor,
      retryable: action === "RETRY_BACKOFF" || action === "RETRY_LATER",
      pendingDraft,
    };
  }

  const lineVariants: Record<string, string> = {};
  for (const [variantId, lineIds] of sources) {
    for (const lineId of lineIds) {
      lineVariants[lineId] = variantId;
    }
  }

  const { data } = result;
  return {
    status: "priced",
    pricedFor,
    pendingDraft,
    currency: data.currency,
    shopCurrency: data.shopCurrency,
    subtotal: data.subtotal,
    canCheckout: data.canCheckout,
    errors: data.errors,
    lineVariants,
    lines: data.lines.map((line) => ({
      variantId: normId(line.variantId),
      productId: normId(line.productId),
      quantity: line.quantity,
      originalUnitPrice: line.originalUnitPrice,
      unitPrice: line.unitPrice,
      lineTotal: line.lineTotal,
      hasRule: line.hasRule,
      minimum: line.minimum,
      maximum: line.maximum,
      increment: line.increment,
    })),
  };
}

/**
 * Where the checkout's own state lives, and why it is not the session.
 *
 * It was a cookie, and a cookie cannot carry this. It travels on the
 * response — so a reply that is lost takes the record of the attempt with it,
 * which is precisely the case the record exists for. Two requests holding the
 * same cookie both read the same stale state and both pass whatever guard it
 * backs. And it has a hard size limit, which forced unresolved invoices to be
 * dropped once there were too many of them.
 *
 * Cart attributes survive a lost response and are read afresh on each
 * request. Mutation results are verified and operations within this worker
 * are serialized per cart; cross-worker atomicity requires a separate shared
 * coordinator. The cart holds invoice ids, URLs, totals, and fingerprints for
 * its own checkout; no API credentials are stored there.
 */
interface CheckoutMark {
  /** Fingerprint of the cart this invoice was made for. */
  mark: string;
  /** The draft order to ask Shopify about when the buyer comes back. */
  draftOrderId: string;
  invoiceUrl: string;
  subtotal: number;
  currency: string;
  at: number;
}

const INVOICES_ATTRIBUTE = "b2b_invoices";
const ATTEMPT_ATTRIBUTE = "b2b_checkout_attempt";

type CartLike = {
  attributes?: { key: string; value?: string | null }[] | null;
};

function attributeValue(cart: CartLike | null, key: string): string | null {
  return (cart?.attributes ?? []).find((a) => a.key === key)?.value ?? null;
}

function parse<T>(raw: string | null, fallback: T): T {
  if (!raw) {
    return fallback;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Every invoice raised for this cart that has not been resolved yet, oldest
 * first.
 *
 * A list rather than one record, because a buyer can raise a second invoice
 * while the first is still payable — changing a quantity gives a new cart
 * fingerprint, which steps past the reuse window above. Keeping only the
 * latest meant paying the earlier invoice settled nothing: the cart asked
 * Shopify about the wrong draft order and left every unit in place.
 */
export function marksFromCart(cart: CartLike | null): CheckoutMark[] {
  const marks = parse<CheckoutMark[]>(
    attributeValue(cart, INVOICES_ATTRIBUTE),
    [],
  );
  return Array.isArray(marks)
    ? marks.filter((mark) => mark?.mark && mark.draftOrderId)
    : [];
}

export async function readCheckoutMarks(
  context: Context,
): Promise<CheckoutMark[]> {
  return marksFromCart(await context.cart.get());
}

/** The most recent invoice, for the reuse guard. */
export async function readCheckoutMark(
  context: Context,
): Promise<CheckoutMark | null> {
  return (await readCheckoutMarks(context)).at(-1) ?? null;
}

async function saveCheckoutMarks(
  context: Context,
  marks: CheckoutMark[],
): Promise<void> {
  await writeCartAttributes(context, {
    [INVOICES_ATTRIBUTE]: marks.length > 0 ? JSON.stringify(marks) : null,
  });
}

/** Adds a newly raised invoice without discarding one still unresolved. */
export async function addCheckoutMark(
  context: Context,
  mark: CheckoutMark,
): Promise<void> {
  const marks = (await readCheckoutMarks(context)).filter(
    (entry) => entry.draftOrderId !== mark.draftOrderId,
  );
  await saveCheckoutMarks(context, [...marks, mark]);
}

/** Drops one invoice from the list — settled, deleted, or long expired. */
export async function clearCheckoutMark(
  context: Context,
  draftOrderId: string,
): Promise<void> {
  const marks = await readCheckoutMarks(context);
  await saveCheckoutMarks(
    context,
    marks.filter((mark) => mark.draftOrderId !== draftOrderId),
  );
}

/**
 * The settlement plan for one draft order, stored before it is applied.
 *
 * Keyed by the draft order's bare id, so two unresolved invoices cannot
 * overwrite each other's plan.
 */
function planAttribute(draftOrderId: string): string {
  return `b2b_settle_${normId(draftOrderId)}`;
}

export function planFromCart(
  cart: CartLike | null,
  draftOrderId: string,
): SettlementPlan | null {
  const plan = parse<SettlementPlan | null>(
    attributeValue(cart, planAttribute(draftOrderId)),
    null,
  );
  return Array.isArray(plan?.lines) ? plan : null;
}

export async function saveSettlementPlan(
  context: Context,
  plan: SettlementPlan,
): Promise<void> {
  await writeCartAttributes(context, {
    [planAttribute(plan.draftOrderId)]: JSON.stringify(plan),
  });
}

export async function clearSettlementPlan(
  context: Context,
  draftOrderId: string,
): Promise<void> {
  await writeCartAttributes(context, {
    [planAttribute(draftOrderId)]: null,
  });
}

interface CheckoutAttempt {
  mark: string;
  at: number;
}

/**
 * A checkout that was started and whose outcome is unknown.
 *
 * Written before B2Bridge is asked, and to the cart rather than the session,
 * so a reply that never arrives still leaves it behind.
 */
export function attemptFromCart(cart: CartLike | null): CheckoutAttempt | null {
  const attempt = parse<CheckoutAttempt | null>(
    attributeValue(cart, ATTEMPT_ATTRIBUTE),
    null,
  );
  return attempt?.mark ? attempt : null;
}

async function writeCheckoutAttempt(
  context: Context,
  attempt: CheckoutAttempt | null,
): Promise<void> {
  await writeCartAttributes(context, {
    [ATTEMPT_ATTRIBUTE]: attempt ? JSON.stringify(attempt) : null,
  });
}

/**
 * How long a paid order is still worth looking for.
 *
 * The buyer has to come back to the storefront for the cart to be settled, so
 * this is the window in which that still happens. Beyond it the record is of
 * no use: the cart they would have been credited against has long since
 * changed.
 */
export const CHECKOUT_PENDING_MS = 24 * 60 * 60 * 1000;

/**
 * Prices the cart again and creates the draft order to pay for it.
 *
 * Only ever from a buyer's click. Every call creates a draft order in the
 * merchant's admin and B2Bridge offers no way to delete one, so a prefetch, a
 * retry or a double submit each leave a real order behind.
 *
 * B2Bridge prices from scratch rather than trusting the figure the cart was
 * showing, so the subtotal that comes back is the one that will be charged —
 * and may differ from the one the buyer was looking at if the merchant edited
 * a price list in between. It is returned for the cart to compare.
 */
export async function createCheckout(context: Context): Promise<CheckoutState> {
  try {
    async function runCheckout() {
      return createCheckoutUnlocked(context);
    }
    return await withCartMutationLock(context, runCheckout);
  } catch (error) {
    console.warn("[B2Bridge] checkout state could not be saved:", error);
    return { status: "unavailable", retryable: false };
  }
}

async function createCheckoutUnlocked(
  context: Context,
): Promise<CheckoutState> {
  const prepared = await prepare(context);
  if (prepared.kind === "stop") {
    if (prepared.reason === "not-applicable") {
      return { status: "not-applicable" };
    }
    return {
      status: "unavailable",
      retryable: prepared.reason === "unavailable",
    };
  }

  // Sequential duplicates — a second tab, a back button, a click after the
  // first one has already landed — get the invoice already made for this cart.
  // The per-cart lock also serializes simultaneous clicks in this worker.
  const mark = fingerprint(pricingKey(prepared.request));
  const prior = await readCheckoutMark(context);
  if (prior?.mark === mark && !prior.invoiceUrl) {
    return { status: "unavailable", retryable: false };
  }
  if (
    prior?.invoiceUrl &&
    prior.mark === mark &&
    Date.now() - prior.at < CHECKOUT_REUSE_MS
  ) {
    return {
      status: "ok",
      invoiceUrl: prior.invoiceUrl,
      subtotal: prior.subtotal,
      currency: prior.currency,
    };
  }

  // Priced once before the draft order is asked for, only to hold the cart to
  // the increments its rule sets. B2Bridge reports an increment on every line
  // and then accepts any quantity regardless of it, so checking out a cart of
  // 12 where the rule says steps of 5 would have B2Bridge create a draft order
  // the merchant's own rule forbids — and there is no endpoint to delete a
  // draft order once it exists. One extra request, on a click that happens
  // once per order, is the cheap half of that trade.
  //
  // `canCheckout` is checked here too. `fetchCheckout` reports the same limits
  // and nothing is created when it refuses, but finding out before asking
  // keeps the two paths from disagreeing about which rules stop a checkout.
  // An earlier attempt on this exact cart never came back, so it may have
  // created a draft order that nothing here knows about. Shopify does, and
  // asking it is the only way to tell — the persisted attempt only proves a
  // request began, not what B2Bridge created. If an invoice
  // for this exact cart is already open, the buyer is sent to pay that one
  // rather than given a second.
  const attempt = attemptFromCart(await context.cart.get());
  if (attempt?.mark === mark) {
    const lookup = await findOpenDraftForCart(
      context,
      prepared.request.customerId,
      prepared.request.lines,
      attempt.at,
    );
    if (lookup.kind === "found") {
      const existing = lookup.draft;
      await addCheckoutMark(context, {
        mark,
        draftOrderId: existing.draftOrderId,
        invoiceUrl: existing.status === "COMPLETED" ? "" : existing.invoiceUrl,
        subtotal: existing.subtotal,
        currency: existing.currency,
        at: Date.now(),
      });
      await writeCheckoutAttempt(context, null);
      if (existing.status === "COMPLETED") {
        // The reply was lost but the order was paid. The pending mark lets
        // settlement subtract it; never send the buyer back to pay it again.
        return { status: "unavailable", retryable: false };
      }
      return {
        status: "ok",
        invoiceUrl: existing.invoiceUrl,
        subtotal: existing.subtotal,
        currency: existing.currency,
      };
    }
    // A failed or incomplete Shopify lookup cannot prove that no draft was
    // created. Never turn an unknown outcome into another chargeable draft.
    if (
      lookup.kind === "unreadable" ||
      Date.now() - attempt.at < CHECKOUT_REUSE_MS
    ) {
      return { status: "unavailable", retryable: false };
    }
  }

  const priced = await fetchCartPricing(context.env, prepared.request);
  if (priced.kind === "failed") {
    const { action } = priced.failure;
    if (action === "SHOW_ERRORS") {
      return { status: "limits" };
    }
    return {
      status: "unavailable",
      retryable: action === "RETRY_BACKOFF" || action === "RETRY_LATER",
    };
  }
  if (!priced.data.canCheckout) {
    return { status: "limits" };
  }
  if (incrementBreaches(priced.data.lines).length > 0) {
    return { status: "limits" };
  }

  // Persist and verify the attempt before asking B2Bridge to create a draft.
  await writeCheckoutAttempt(context, { mark, at: Date.now() });

  const result = await fetchCheckout(context.env, prepared.request);
  if (result.kind === "failed") {
    const { action, status } = result.failure;
    // Only a reply that proves nothing was created settles the attempt. A
    // gateway 502, 503 or 504 proves no such thing — the request may well have
    // reached B2Bridge, created the draft order, and lost its way back — yet
    // it classifies as `RETRY_LATER` and used to clear the record, so the next
    // click skipped reconciliation and asked for a second invoice.
    //
    // What does prove it is B2Bridge itself refusing the request: a 4xx
    // carrying a code it validated against. Those, and only those, clear the
    // attempt, which is what lets a buyer retry a cart that was merely
    // refused.
    const refusedOutright =
      status > 0 &&
      status < 500 &&
      (action === "SHOW_ERRORS" ||
        action === "FIX_REQUEST" ||
        action === "DROP_LINES");
    if (refusedOutright) {
      await writeCheckoutAttempt(context, null);
    }
    // The cart broke an order rule. Nothing was created, and the cart already
    // knows how to say which rule — so this only has to send them back to it.
    if (action === "SHOW_ERRORS") {
      return { status: "limits" };
    }
    return {
      status: "unavailable",
      retryable: action === "RETRY_BACKOFF" || action === "RETRY_LATER",
    };
  }

  await addCheckoutMark(context, {
    mark,
    draftOrderId: result.data.draftOrderId,
    invoiceUrl: result.data.invoiceUrl,
    subtotal: result.data.subtotal,
    currency: result.data.currency,
    at: Date.now(),
  });
  await writeCheckoutAttempt(context, null);

  return {
    status: "ok",
    invoiceUrl: result.data.invoiceUrl,
    subtotal: result.data.subtotal,
    currency: result.data.currency,
  };
}
