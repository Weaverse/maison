import { useB2BLocation } from "~/components/b2b/b2b-location-provider";
import { useTranslation } from "@weaverse/hydrogen/react-router";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import {
  type CartData,
  useCartData,
  useCartMutating,
  usePendingCartAdds,
  useSettledCart,
} from "~/components/cart/cart-store";
import { useSelectedLocale } from "~/hooks/use-locale";
import { usePrefixPathWithLocale } from "~/hooks/use-prefix-path-with-locale";
import {
  cartPricingIdentity,
  cartPricingKey,
  changedProducts,
  changedVariants,
  fetchDecision,
  incrementBreaches,
  isAnswerCurrent,
  normId,
  productDiscountRate,
  RETRY_DELAYS_MS,
  shouldCache,
} from "~/utils/b2bridge/headless";
import type {
  CartPricingResponse,
  CartPricingState,
  PricedCartLine,
} from "~/utils/b2bridge/types";

/**
 * B2Bridge prices for the cart, fetched once and read by every part of it.
 *
 * The request carries no cart: `/api/b2b-cart-pricing` reads the session's own
 * cart, so this only has to decide *when* to ask. That matters because the
 * rate limit is 20 requests a minute for the whole shop, shared with every
 * other B2Bridge endpoint — a cart that refetches on each `+` click would
 * exhaust it between two buyers.
 *
 * Three guards decide that, and each one stops a different burst:
 *
 * 1. The key comes from the *server's* cart, so a quantity Shopify has not
 *    accepted yet cannot be priced.
 * 2. Nothing is fetched while the optimistic cart disagrees with it. Clicking
 *    `+` four times walks the server cart through four states; waiting for it
 *    to stand still collapses them into one request instead of four.
 * 3. Answers are kept against their key for a short while, so going `+` then
 *    `−` back to a quantity already priced costs nothing. Remembering only the
 *    latest key would not do: that walk is `A → B → A`, and `A` is not `B`.
 */

/**
 * Long enough to absorb a spammed stepper, short enough not to be felt.
 *
 * Waiting for the cart to settle already collapses most of a burst, but the
 * two carts can agree for a render in the middle of one, and at 20 requests a
 * minute for the whole shop a few of those are expensive. Past roughly this
 * mark the delay stops buying protection and starts being a spinner the buyer
 * watches for no reason.
 */
const DEBOUNCE_MS = 250;

/**
 * How long a priced cart may be reused.
 *
 * Short on purpose. The merchant can change a price list at any moment and
 * B2Bridge publishes no webhook for it, so this is the window in which the
 * cart may show a price that has just moved. Checkout prices the cart again
 * server-side regardless, so a stale figure here can be shown but not charged.
 */
const CACHE_TTL_MS = 30_000;

/**
 * How long a click may sit marked before the cart has shown any sign of it.
 *
 * Longer than the stepper's own 300ms debounce, so an ordinary click keeps
 * its placeholder the whole way through; short enough that a click which
 * never reaches the cart does not leave one standing.
 */
const MARK_GRACE_MS = 800;
/** Recover the UI if Shopify never confirms a submitted cart change. */
const SUBMISSION_GRACE_MS = 10_000;
/** A cancelled or rejected add must not leave every cart price loading. */
const ADD_INTENT_GRACE_MS = 3_000;

interface B2BPricingValue {
  /** `null` until the first response. */
  state: CartPricingState | null;
  loading: boolean;
  /**
   * The prices on screen answer an older cart than the one in the session.
   *
   * Truer than `loading` for deciding what to show the buyer: a quantity
   * change spends 400ms in the debounce before any request starts, and the
   * fetcher is idle through all of it while the figures are already wrong.
   */
  stale: boolean;
  /**
   * The cart has lines but B2Bridge has not decided who prices them yet.
   * The company location can arrive after the drawer opens, so Shopify's
   * currency must stay hidden until the answer confirms it is applicable.
   */
  awaitingB2BPrices: boolean;
  /**
   * Bare product ids whose prices are being worked out.
   *
   * Quantity edits mark the affected product and its variants. Adding a new
   * line marks every product already in the cart because an order-wide tier
   * may change all of their prices.
   */
  recalculating: Set<string>;
  /**
   * Mark a product as being worked out, from the moment the buyer touches it.
   *
   * `recalculating` is derived from the cart, and the cart does not change
   * until a stepper's debounce elapses and the request is in flight. It also
   * says nothing at all until a first answer exists to be out of date, so the
   * very first `+` on a product drew no placeholder while every later one
   * did. Calling this on the click closes both gaps: the figures go to a
   * placeholder on the click and stay there until the price that replaces
   * them is the final one, tier included.
   */
  markRecalculating: (productId: string | null) => void;
  /** The stepper has sent its debounced cart mutation. */
  markSubmitted: (productId: string | null) => void;
  /** Shopify has answered that mutation, so its settled cart can be priced. */
  markConfirmed: (productId: string | null) => void;
  /**
   * Variant and product ids → the name to show in a limit message.
   *
   * Taken from the cart rather than from B2Bridge: the API's own `message` is
   * English only, while the cart already holds every title in the locale the
   * buyer is reading.
   */
  names: Record<string, string>;
  /**
   * Cart line id → bare variant id, for the hooks that price one line.
   *
   * Comes from the cart, never from `state`. See `cartLineVariants`.
   */
  lineVariants: Map<string, string>;
  /**
   * Who is being priced, where, and what they hold — the optimistic cart, so
   * it changes the moment the buyer touches it.
   *
   * An invoice belongs to the cart it was raised for. Anything holding on to
   * a checkout result compares this against the value it had when the result
   * arrived, and drops it when they differ.
   */
  cartKey: string;
}

const EMPTY_SET: Set<string> = new Set();
const EMPTY_LINE_VARIANTS = new Map<string, string>();

const B2BPricingContext = createContext<B2BPricingValue>({
  state: null,
  loading: false,
  stale: false,
  awaitingB2BPrices: false,
  recalculating: EMPTY_SET,
  markRecalculating: () => {
    /* no provider, nothing to mark */
  },
  markSubmitted: () => {
    /* no provider, nothing to submit */
  },
  markConfirmed: () => {
    /* no provider, nothing to confirm */
  },
  names: {},
  lineVariants: EMPTY_LINE_VARIANTS,
  cartKey: "",
});

/** The cart as the server knows it, reduced to what changes a price. */
function cartNames(cart: CartData | null): Record<string, string> {
  const names: Record<string, string> = {};
  for (const node of cart?.lines?.nodes ?? []) {
    const variant = node.merchandise;
    if (!variant?.id) {
      continue;
    }
    const product = variant.product?.title ?? "";
    const label =
      variant.title && variant.title !== "Default Title"
        ? `${product} - ${variant.title}`
        : product;
    names[normId(variant.id)] = label;
    if (variant.product?.id) {
      names[normId(variant.product.id)] = product;
    }
  }
  return names;
}

/** Bare variant id → the bare product id it belongs to. */
/**
 * Cart line id → bare variant id, taken from the cart rather than from the
 * pricing answer.
 *
 * `CartPricingState` carries a map of its own, built server-side from the cart
 * it priced. Reading that one put stale line ids in front of the buyer: the
 * cache is keyed by variant and quantity only, so an answer computed for one
 * cart is reused for any later cart holding the same quantities — and if those
 * quantities now sit on different line ids, every per-line lookup misses. The
 * line then falls back to Shopify's retail price while the summary keeps
 * showing B2Bridge's subtotal, which is two prices for one cart.
 *
 * Which line holds which variant is a fact about the cart on screen, not about
 * the answer, so it is read from the cart every render and cannot go stale.
 */
function cartLineVariants(cart: CartData | null): Map<string, string> {
  const map = new Map<string, string>();
  for (const node of cart?.lines?.nodes ?? []) {
    const variantId = node.merchandise?.id;
    if (node.id && variantId) {
      map.set(node.id, normId(variantId));
    }
  }
  return map;
}

function cartVariantProducts(cart: CartData | null): Map<string, string> {
  const map = new Map<string, string>();
  for (const node of cart?.lines?.nodes ?? []) {
    const variantId = node.merchandise?.id;
    const productId = node.merchandise?.product?.id;
    if (variantId && productId) {
      map.set(normId(variantId), normId(productId));
    }
  }
  return map;
}

/** Variant → product, for the lines the last answer priced. */
function pricedVariantProducts(
  state: CartPricingState | null,
): Map<string, string> {
  const map = new Map<string, string>();
  if (state?.status === "priced") {
    for (const line of state.lines) {
      map.set(normId(line.variantId), normId(line.productId));
    }
  }
  return map;
}

/**
 * Who is being priced and where, ahead of what is in their cart.
 *
 * The cache and in-flight key live in module scope and are shared by every
 * mounted provider, so a key of lines alone made
 * two different buyers — or the same buyer in two markets — look like one
 * request. Changing country through the selector keeps the quantities, which
 * meant the cache answered with the previous market's prices and currency and
 * never asked about the new one.
 *
 * `path` carries the locale prefix, and the locale is what the server resolves
 * the market from, so it is the same signal the answer was computed under.
 */
/**
 * Dedupe state lives in the module, not in a ref.
 *
 * More than one provider can be mounted at once — the drawer wraps one while
 * the product page's variant list wraps another — and per-component refs would
 * let each of them spend its own request on the same cart. There is one cart
 * per tab, so module scope is the scope this belongs in.
 */
const priceCache = new Map<string, { state: CartPricingState; at: number }>();
let inFlightKey: string | null = null;
/** Whether B2Bridge has priced a cart in this tab (`expectsB2BPrices`). */
let pricedInThisTab = false;

const B2BPricingPresent = createContext(false);

/**
 * Supplies the cart's B2Bridge prices to everything below it.
 *
 * Nests harmlessly: the cart drawer wraps the free-shipping bar *and* the cart
 * together, while `Cart` wraps itself for the cart page, so on the drawer both
 * are mounted. The inner one steps aside rather than opening a second request
 * for the same cart — at 20 requests a minute, a duplicate is expensive.
 */
export function B2BPricingProvider(props: { children: React.ReactNode }) {
  const nested = useContext(B2BPricingPresent);
  if (nested) {
    return props.children;
  }
  return <B2BPricingRoot {...props} />;
}

function B2BPricingRoot({ children }: { children: React.ReactNode }) {
  // Both read from the cart store here rather than taken as props: every
  // mount point needs them, and one that passed the wrong cart would silently
  // lose either the guard against pricing a cart Shopify has not accepted or
  // the instant feedback below. `cart` is the last cart Shopify confirmed;
  // `optimisticCart` includes the changes still in flight.
  const cart = useSettledCart();
  const optimisticCart = useCartData();
  let pendingAdds = usePendingCartAdds();
  let adding = pendingAdds.length > 0;
  const fetcher = useFetcher<CartPricingResponse>({ key: "b2b-cart-pricing" });
  const path = usePrefixPathWithLocale("/api/b2b-cart-pricing");
  const [state, setState] = useState<CartPricingState | null>(null);

  const identity = cartPricingIdentity(cart, path);
  const key = cartPricingKey(cart, identity);
  // The optimistic cart is what the buyer just acted on, so it is what the
  // spinners must answer to. A pending `+` leaves the two disagreeing until
  // Shopify catches up.
  const optimisticKey = cartPricingKey(optimisticCart, identity);
  const settled = key === optimisticKey;

  // A changed identity does not make the answer on screen stale, it makes it
  // somebody else's. Dropping it puts the gate back to `pending`, so nothing
  // is shown or checked out at the previous market's prices while the new
  // ones are being worked out.
  // The company location prices the cart but is the session's, not the
  // cart's, so it is not in the key; a change of it drops what is on screen
  // and every cached answer, which belonged to the previous location.
  // The location arrives after mount (`/b2blocations`); only a change from
  // one known location to another is a different buyer context.
  const { company, companyLocationId } = useB2BLocation();
  // A company contact, or a buyer this tab has already had B2B prices for (a
  // customer-group buyer has no company).
  const expectsB2BPrices = Boolean(company) || pricedInThisTab;
  const [locationGeneration, setLocationGeneration] = useState(0);
  const seenIdentity = useRef(identity);
  const seenLocation = useRef(companyLocationId);
  useEffect(() => {
    const locationChanged =
      Boolean(seenLocation.current) &&
      Boolean(companyLocationId) &&
      seenLocation.current !== companyLocationId;
    if (companyLocationId) {
      seenLocation.current = companyLocationId;
    }
    if (seenIdentity.current === identity && !locationChanged) {
      return;
    }
    seenIdentity.current = identity;
    if (locationChanged) {
      priceCache.clear();
      // A request still out was for the old location; do not wait on it.
      inFlightKey = null;
      // The key is unchanged, so only this makes the effect below ask again;
      // its new load cancels any request still out for the old location.
      setLocationGeneration((generation) => generation + 1);
    }
    setState(null);
    setAnsweredKey(null);
  }, [identity, companyLocationId]);

  const retries = useRef(0);
  /**
   * Products the buyer has just touched, marked on the click itself.
   *
   * Held here rather than in the stepper because a tier is reached on a
   * product's combined quantity: a `+` on one variant moves the price of
   * every row in its table, including the ones still at zero.
   */
  let [marked, setMarked] = useState<Set<string>>(EMPTY_SET);
  let [localEdits, setLocalEdits] = useState<Set<string>>(EMPTY_SET);
  let [submissions, setSubmissions] = useState<Map<string, number>>(new Map());
  let [addStartKey, setAddStartKey] = useState<string | null>(null);
  useEffect(() => {
    if (adding) {
      setAddStartKey((current) => current ?? key);
    }
  }, [adding, key]);
  let sawWorkAfterMark = useRef(false);
  function markRecalculating(productId: string | null) {
    if (!productId) {
      return;
    }
    let id = normId(productId);
    // An answer for the cart *before* this press is not the answer that may
    // clear its placeholder, even if its key is still current during debounce.
    sawWorkAfterMark.current = false;
    setLocalEdits((current) => new Set(current).add(id));
    // A new Set even when the id is already in it: the hold below is keyed to
    // this value, and a second press inside one burst has to restart it rather
    // than let the first press's clock run out mid-burst.
    setMarked((current) => new Set(current).add(id));
  }
  function markSubmitted(productId: string | null) {
    if (!productId) {
      return;
    }
    let id = normId(productId);
    sawWorkAfterMark.current = false;
    setSubmissions((current) => {
      let next = new Map(current);
      next.set(id, (next.get(id) ?? 0) + 1);
      return next;
    });
    setLocalEdits((current) => {
      let next = new Set(current);
      next.delete(id);
      return next;
    });
  }
  function markConfirmed(productId: string | null) {
    if (!productId) {
      return;
    }
    let id = normId(productId);
    sawWorkAfterMark.current = true;
    setSubmissions((current) => {
      let next = new Map(current);
      let remaining = (next.get(id) ?? 0) - 1;
      if (remaining > 0) {
        next.set(id, remaining);
      } else {
        next.delete(id);
      }
      return next;
    });
  }
  /** The cart key the current `state` was computed for. */
  const [answeredKey, setAnsweredKey] = useState<string | null>(null);
  // A cart edit renders before the next pricing response arrives. Keep the
  // current key available to the response effect without rerunning that effect
  // against fetcher.data from the previous cart.
  const currentKey = useRef(key);
  currentKey.current = key;
  // `fetcher.load` is a fresh function on every render; holding it in a ref
  // keeps it out of the effect's dependencies.
  const load = useRef(fetcher.load);
  load.current = fetcher.load;

  useEffect(() => {
    const cached = priceCache.get(key) ?? null;
    const decision = fetchDecision({
      key,
      settled,
      inFlight: inFlightKey,
      cachedAt: cached?.at ?? null,
      now: Date.now(),
      ttlMs: CACHE_TTL_MS,
    });

    if (decision === "idle") {
      setState(null);
      setAnsweredKey(null);
      return;
    }
    if (decision === "wait") {
      return;
    }
    if (decision === "use-cache") {
      setState(cached.state);
      setAnsweredKey(key);
      return;
    }

    const timer = setTimeout(() => {
      inFlightKey = key;
      load.current(path);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [key, settled, path, locationGeneration]);

  useEffect(() => {
    if (!fetcher.data) {
      return;
    }
    const answered = fetcher.data.pricedFor;
    // A response may describe a different server cart than the one this
    // fetch started for. Never leave that request marked in flight forever.
    inFlightKey = null;
    if (!answered) {
      return;
    }
    // Worth keeping even when it is no longer wanted: the buyer may well come
    // back to that quantity, and then it costs nothing.
    if (shouldCache(fetcher.data)) {
      priceCache.set(answered, { state: fetcher.data, at: Date.now() });
      pricedInThisTab = true;
    }
    if (!isAnswerCurrent(answered, currentKey.current)) {
      return;
    }
    setState(fetcher.data);
    setAnsweredKey(answered);
  }, [fetcher.data]);

  // A failure that said it was worth retrying gets a couple of attempts on a
  // widening delay. Without this a single rate-limited call leaves the cart
  // showing "unavailable" until the buyer happens to change something, which
  // reads as the integration being broken rather than busy.
  useEffect(() => {
    if (state?.status !== "unavailable" || !state.retryable) {
      retries.current = 0;
      return;
    }
    const delay = RETRY_DELAYS_MS[retries.current];
    if (delay === undefined) {
      return;
    }
    const timer = setTimeout(() => {
      retries.current += 1;
      inFlightKey = key;
      load.current(path);
    }, delay);
    return () => clearTimeout(timer);
  }, [state, key, path]);

  // An invoice was raised and nobody has told us whether it was paid. Asking
  // once per answer that reports one is enough: the route is cheap when there
  // is nothing to settle, and it clears the record as soon as there is.
  const settle = useFetcher<{ settled: boolean }>({ key: "b2b-settle" });
  const settlePath = usePrefixPathWithLocale("/api/b2b-settle");
  const asked = useRef<string | null>(null);

  useEffect(() => {
    if (!state?.pendingDraft || settle.state !== "idle") {
      return;
    }
    // Once per cart. Settling changes the cart, which brings a new key here,
    // and without this the two would chase each other.
    if (asked.current === key) {
      return;
    }
    asked.current = key;
    settle.submit(null, { method: "post", action: settlePath });
  }, [state?.pendingDraft, key, settlePath, settle.state, settle.submit]);

  // Both sources: the cart as it stands, and the answer on screen, so a
  // variant just removed still names the product it left.
  const variantProducts = new Map([
    ...pricedVariantProducts(state),
    ...cartVariantProducts(optimisticCart),
  ]);

  // An empty confirmed cart has no key. Its first optimistic add still needs
  // to hold all monetary UI until Shopify confirms the line and B2Bridge has
  // decided which currency applies.
  const outOfDate = Boolean(optimisticKey) && (!settled || key !== answeredKey);
  const changed = changedVariants(answeredKey, optimisticKey);
  let derivedProducts = (() => {
    if (!outOfDate) {
      return EMPTY_SET;
    }
    // Nothing priced yet. For a guest the prices on screen are Shopify's and
    // final, so there is nothing to announce. For a B2B buyer they are
    // Shopify's in the page's market (CA$ for a Vietnam location on the
    // unprefixed page), shown for the second before B2Bridge's first answer:
    // a cart that went from empty to one line flashed that figure, then the
    // right one. Hold every product in the cart until the answer lands.
    if (state?.status !== "priced") {
      return expectsB2BPrices
        ? new Set(cartVariantProducts(optimisticCart).values())
        : EMPTY_SET;
    }
    // Out of date, but with no answer to compare against there is no way to
    // say which product moved — a provider mounted mid-session, such as the
    // drawer's, starts here. Marking everything is noisier than it needs to
    // be and still truthful; marking nothing would leave the buyer with no
    // sign that anything is happening at all.
    if (changed.size === 0) {
      return new Set(variantProducts.values());
    }
    return changedProducts(changed, variantProducts);
  })();
  // A new line can change an order-wide tier, so every existing line waits
  // from the add click through the answer for the new cart. The intent may
  // briefly disappear between Shopify's confirmation and B2Bridge's answer;
  // `addStartKey` bridges that interval.
  let addRepricing = adding || addStartKey !== null;
  // The products the buyer just pressed are always in: in an empty cart
  // `variantProducts` holds nothing yet, and the first add showed no loading
  // at all for its first second.
  let pendingProducts = addRepricing
    ? new Set([...variantProducts.values(), ...derivedProducts, ...marked])
    : marked.size === 0
      ? derivedProducts
      : new Set([...derivedProducts, ...marked]);

  // A mark is held until the figures that replace it are final, and no longer.
  //
  // `outOfDate` alone cannot say when that is. It is false for the beat between
  // the click and the request going out, false again once the answer lands,
  // and false throughout for a cart that started empty — `cartPricingKey`
  // returns "" for one, so the first `+` on an empty cart would otherwise time
  // out while its own `LinesAdd` was still in flight. So the hold watches the
  // work itself: a cart mutation anywhere on the page, or this provider's own
  // pricing request. Only when both are quiet does the answer decide, and the
  // timer is the cap for the case where nothing ever confirms the figures — a
  // `+` and a `-` that cancel out before either reaches the cart, or a pricing
  // request that will not answer. A submitted change cannot use the short
  // grace period: Standard Actions can briefly report an idle cart before
  // its confirmed line arrives, while the old B2Bridge answer still matches
  // the old cart key. Releasing the mark then shows a zero line total and
  // starts a second loading phase when the new cart arrives.
  let cartMutating = useCartMutating();
  let pricingLoading = fetcher.state !== "idle";
  let answerIsCurrent = Boolean(key) && !outOfDate;
  useEffect(() => {
    if (addStartKey === null || adding || cartMutating || pricingLoading) {
      return;
    }
    if (key !== addStartKey) {
      if (answerIsCurrent) {
        setAddStartKey(null);
      }
      return;
    }
    let timer = setTimeout(() => setAddStartKey(null), ADD_INTENT_GRACE_MS);
    return () => clearTimeout(timer);
  }, [addStartKey, adding, cartMutating, pricingLoading, key, answerIsCurrent]);
  useEffect(() => {
    if (marked.size === 0) {
      return;
    }
    if (cartMutating || pricingLoading) {
      sawWorkAfterMark.current = true;
      return;
    }
    if (
      localEdits.size === 0 &&
      submissions.size === 0 &&
      sawWorkAfterMark.current &&
      answerIsCurrent
    ) {
      sawWorkAfterMark.current = false;
      setMarked(EMPTY_SET);
      return;
    }
    let timer = setTimeout(
      () => {
        sawWorkAfterMark.current = false;
        setLocalEdits(EMPTY_SET);
        setSubmissions(new Map());
        setMarked(EMPTY_SET);
      },
      submissions.size > 0 ? SUBMISSION_GRACE_MS : MARK_GRACE_MS,
    );
    return () => clearTimeout(timer);
  }, [
    marked,
    localEdits,
    submissions,
    answerIsCurrent,
    cartMutating,
    pricingLoading,
  ]);

  return (
    <B2BPricingPresent.Provider value={true}>
      <B2BPricingContext.Provider
        value={{
          state,
          loading: pricingLoading,
          // `!settled` is what makes this true the moment a stepper is
          // clicked. Waiting for the server cart to come back first leaves a
          // beat of silence after the click that reads as nothing happening.
          stale: outOfDate || addRepricing,
          awaitingB2BPrices:
            (outOfDate || addRepricing) && state?.status !== "priced",
          recalculating: pendingProducts,
          markRecalculating,
          markSubmitted,
          markConfirmed,
          names: cartNames(cart),
          // Both carts, optimistic last: the lines on screen come from the
          // optimistic cart, so its ids are the ones looked up, while the
          // server's keep a line that is mid-removal resolvable.
          lineVariants: new Map([
            ...cartLineVariants(cart),
            ...cartLineVariants(optimisticCart),
          ]),
          cartKey: optimisticKey,
        }}
      >
        {children}
      </B2BPricingContext.Provider>
    </B2BPricingPresent.Provider>
  );
}

export function useB2BPricing(): B2BPricingValue {
  return useContext(B2BPricingContext);
}

/**
 * The B2B price for one cart line, or `null` when B2Bridge is not pricing it.
 *
 * Several cart lines can share one priced line — the same variant ordered with
 * different engraving is two lines in Shopify and one line here — so the unit
 * price is shared while each cart line keeps its own quantity.
 *
 * A line with no rule is still returned. B2Bridge sets its `unitPrice` to
 * Shopify's own price in that case, so using it keeps one arithmetic across a
 * mixed cart; `hasRule` is there for callers that need to tell the two apart,
 * such as deciding whether a strikethrough means anything.
 */
export function useB2BLinePrice(lineId: string): PricedCartLine | null {
  const { state, lineVariants } = useB2BPricing();
  if (state?.status !== "priced" || !lineId) {
    return null;
  }
  const variantId = lineVariants.get(lineId);
  if (!variantId) {
    return null;
  }
  return state.lines.find((entry) => entry.variantId === variantId) ?? null;
}

/**
 * What a subset of the cart comes to at B2B prices.
 *
 * The product page's variant list totals only the lines of the product being
 * viewed, so it cannot use the cart-wide `subtotal`. Returns `null` unless
 * every line asked about is priced, because a total that silently mixes B2B
 * and Shopify figures is worse than one the caller knows it cannot show.
 */
export function useB2BLinesTotal(
  lines: { id: string; quantity: number }[],
): { amount: number; currency: string } | null {
  const { state, lineVariants } = useB2BPricing();
  if (state?.status !== "priced") {
    return null;
  }
  let amount = 0;
  for (const line of lines) {
    const variantId = lineVariants.get(line.id);
    const priced = variantId
      ? state.lines.find((entry) => entry.variantId === variantId)
      : null;
    if (!priced) {
      return null;
    }
    amount += priced.unitPrice * line.quantity;
  }
  return { amount, currency: state.currency };
}

export interface CheckoutGate {
  blocked: boolean;
  /**
   * `pending` — nothing has come back yet, so it is not yet known whether
   * this buyer is priced by B2Bridge at all. Nothing is wrong; the cart
   * simply cannot say that Shopify's price is the right one.
   * `limits` — the cart breaks an order rule and the buyer can fix it.
   * `unavailable` — B2Bridge could not price the cart, so no price is
   * trustworthy and Shopify's own must not be charged instead.
   */
  reason: "pending" | "limits" | "unavailable" | null;
}

/** Whether the buyer may proceed to checkout, and why not. */
export function useCheckoutGate(): CheckoutGate {
  const { state, stale } = useB2BPricing();
  // No answer yet — the first render, the 250ms debounce, the request itself.
  // A wholesale buyer and a retail one look identical here, and the fallthrough
  // below treats that as "not a B2B cart", which put Shopify's checkout link on
  // screen at retail prices before pricing had been asked for. Shut until the
  // server says positively that B2Bridge does not price this cart.
  if (!state || stale) {
    return { blocked: true, reason: "pending" };
  }
  if (state?.status === "unavailable") {
    return { blocked: true, reason: "unavailable" };
  }
  if (state?.status === "priced" && !state.canCheckout) {
    return { blocked: true, reason: "limits" };
  }
  // `canCheckout` does not cover the increment — B2Bridge reports one per line
  // and then accepts any quantity against it, so the only thing standing
  // between a cart of 12 and a draft order the merchant's rule forbids is this
  // check and the matching one in `createCheckout`. Both are needed: this one
  // so the button is disabled rather than failing on click, that one because a
  // disabled button is not a rule.
  if (state?.status === "priced" && incrementBreaches(state.lines).length > 0) {
    return { blocked: true, reason: "limits" };
  }
  return { blocked: false, reason: null };
}

/**
 * The cart's order-limit violations, in the buyer's own language.
 *
 * B2Bridge sends a ready-made `message`, but only in English. The structured
 * fields beside it carry everything needed to say the same thing from the
 * catalogue, so that is what is shown — and the API's sentence stays as the
 * fallback for a shape this does not recognise, which is better than an empty
 * line and makes a new `code` visible rather than silent.
 */
export function useLimitMessages(): string[] {
  const { t } = useTranslation();
  const { state, names } = useB2BPricing();
  const locale = useSelectedLocale();

  if (state?.status !== "priced") {
    return [];
  }

  const messages = state.errors.map((error) => {
    const id = error.variantId ?? error.productId;
    const name =
      (id ? names[normId(id)] : null) ||
      (error.scope === "PRICE_LIST" ? t("cart.b2bLimitOrder") : null);
    const below = error.code === "BELOW_MINIMUM";
    const value = below ? error.minimum : error.maximum;
    if (!name || value == null) {
      return error.message;
    }

    const byQuantity = error.limitBy === "QUANTITY";
    // Amount limits are in the shop currency (v1.1). Without it, B2Bridge's
    // own message, already written in it, rather than a guessed currency.
    if (!byQuantity && !state.shopCurrency) {
      return error.message;
    }
    const limit = byQuantity
      ? String(value)
      : new Intl.NumberFormat(
          `${locale.language.toLowerCase()}-${locale.country}`,
          { style: "currency", currency: state.shopCurrency },
        ).format(value);

    if (below) {
      return t(
        byQuantity ? "cart.b2bLimitMinQuantity" : "cart.b2bLimitMinAmount",
        { name, limit },
      );
    }
    return t(
      byQuantity ? "cart.b2bLimitMaxQuantity" : "cart.b2bLimitMaxAmount",
      { name, limit },
    );
  });

  // Appended rather than merged into `errors`: these are this storefront's
  // own finding, not something B2Bridge reported, and naming the quantity to
  // change to is the whole point — the buyer cannot act on "multiples of 5"
  // without being told which of their lines is wrong.
  for (const breach of incrementBreaches(state.lines)) {
    const name = names[breach.variantId];
    if (!name) {
      continue;
    }
    messages.push(
      t("cart.b2bLimitIncrement", {
        name,
        increment: String(breach.increment),
        quantity: String(breach.quantity),
        allowed: String(breach.allowed),
      }),
    );
  }

  return messages;
}

/**
 * Whether this product's prices are being worked out right now.
 *
 * Asked per product, so every variant of it answers the same — which is what
 * the pricing actually does.
 */
export function useProductRecalculating(productId: string | null): boolean {
  const { recalculating } = useB2BPricing();
  return productId ? recalculating.has(normId(productId)) : false;
}

/**
 * The rate this product's variants are currently discounted by, or `null`.
 *
 * Lets a variant nobody has added yet show the price it would be sold at
 * instead of its list price, which otherwise reads as "this one is excluded"
 * beside a sibling that is plainly discounted.
 */
export function useB2BProductRate(productId: string | null): number | null {
  const { state } = useB2BPricing();
  if (!productId || state?.status !== "priced") {
    return null;
  }
  return productDiscountRate(state.lines, normId(productId));
}
