import { createCartComponents } from "@shopify/hydrogen/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { cartHandlers } from "~/.server/cart";

/**
 * The cart store, typed with the theme's cart fragment.
 *
 * Hydrogen 2026.10 keeps the cart in a client store that talks to the cart
 * handlers at `/api/cart` (see `app/.server/cart.ts`) through Shopify's
 * Standard Actions. It applies every change optimistically, tracks what is in
 * flight in `pending`, and scopes errors to the line or code they concern.
 * `CartProvider` wraps the app in `root.tsx`, seeded with the cart the root
 * loader read.
 */
export const {
  CartProvider,
  useCart,
  useOptionalCart,
  useCartActions,
  useCartForm,
} = createCartComponents<typeof cartHandlers>();

type CartStateOf<T> = T extends (
  selector: (state: infer S) => unknown,
) => unknown
  ? S
  : never;

export type CartState = CartStateOf<typeof useCart>;
export type CartData = CartState["data"];
export type CartLine = CartData["lines"]["nodes"][number];

/** The id the store gives a line it added before Shopify answered. */
export function isOptimisticLine(line: { id: string }) {
  return line.id.startsWith("optimistic:");
}

/** The cart as the shopper sees it, unconfirmed changes included. */
export function useCartData(): CartData {
  return useCart((state) => state.data);
}

/** `true` while any cart change is in flight or the store is reconciling. */
export function useCartMutating(): boolean {
  return useCart(
    (state) =>
      state.loading ||
      state.revalidating === true ||
      state.pending.lines.size > 0 ||
      state.pending.discountCodes.size > 0 ||
      state.pending.note ||
      state.pending.attributes,
  );
}

/** `true` while a change to this line is in flight. */
export function useLinePending(lineId: string): boolean {
  return useCart((state) => state.pending.lines.has(lineId));
}

/**
 * The last cart Shopify confirmed, or `null` before there is one.
 *
 * The store's `data` includes changes Shopify has not answered yet. Anything
 * that must only act on a cart the server accepted — B2B pricing asks
 * B2Bridge to price exactly the cart checkout will see — reads this instead:
 * it is `data` whenever nothing is in flight, and the previous such `data`
 * while something is.
 */
export function useSettledCart(): CartData | null {
  const settledNow = useCart((state) =>
    state.loading ||
    state.revalidating === true ||
    state.pending.lines.size > 0 ||
    state.pending.discountCodes.size > 0 ||
    state.pending.note ||
    state.pending.attributes
      ? null
      : state.data,
  );
  const last = useRef<CartData | null>(null);
  if (settledNow) {
    last.current = settledNow;
  }
  return settledNow ?? last.current;
}

/**
 * Posts to one of the theme's own cart endpoints (`/api/cart/gift-cards`,
 * `/api/cart/buyer-identity`) and returns its JSON.
 *
 * These are Hydrogen route handlers, not React Router routes, so a fetcher
 * cannot reach them, and they change the cart outside Standard Actions, so
 * the caller refreshes the store afterwards (`useCartActions().refresh()`).
 */
export async function postCartEndpoint<T>(
  path: string,
  body: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`${path} answered ${response.status}`);
  }
  return (await response.json()) as T;
}

/** A line to add: a variant, a quantity, and optionally a selling plan. */
export type CartLineAddition = {
  merchandiseId: string;
  quantity: number;
  sellingPlanId?: string;
  attributes?: { key: string; value: string }[];
};

type PendingCartAdd = { lines: CartLineAddition[] };
const EMPTY_PENDING_CART_ADDS: PendingCartAdd[] = [];
let pendingCartAdds: PendingCartAdd[] = EMPTY_PENDING_CART_ADDS;
const pendingCartAddListeners = new Set<() => void>();

function subscribePendingCartAdds(listener: () => void) {
  pendingCartAddListeners.add(listener);
  return () => pendingCartAddListeners.delete(listener);
}

function getPendingCartAdds() {
  return pendingCartAdds;
}

function getServerPendingCartAdds() {
  return EMPTY_PENDING_CART_ADDS;
}

function updatePendingCartAdds(next: PendingCartAdd[]) {
  pendingCartAdds = next;
  for (const listener of pendingCartAddListeners) {
    listener();
  }
}

/** Show an add in the drawer from the click, before a debounced cart request. */
export function beginPendingCartAdd(lines: CartLineAddition[]) {
  const pendingAdd = { lines };
  updatePendingCartAdds([...pendingCartAdds, pendingAdd]);
  return function finishPendingCartAdd() {
    updatePendingCartAdds(
      pendingCartAdds.filter((entry) => entry !== pendingAdd),
    );
  };
}

/** Add requests can be pending before Hydrogen has a line to project. */
export function usePendingCartAdds() {
  return useSyncExternalStore(
    subscribePendingCartAdds,
    getPendingCartAdds,
    getServerPendingCartAdds,
  );
}

/**
 * Adds lines through Shopify's Standard Actions, so the cart store projects
 * them at once and reconciles them with Shopify's answer.
 *
 * For adds that are not one product form: several variants at once (the
 * variant list, a bundle), or a button with no form around it. Only additions
 * batch; send each update or removal as its own change. Resolves with
 * Shopify's answer, and rejects when the runtime is not loaded yet.
 */
export async function addCartLines(lines: CartLineAddition[]) {
  const updateCart = window.Shopify?.actions?.updateCart;
  if (!updateCart || updateCart.isDefault?.()) {
    throw new Error("The cart is not ready yet");
  }
  const finishPendingAdd = beginPendingCartAdd(lines);
  try {
    return await updateCart({ lines });
  } finally {
    finishPendingAdd();
  }
}

/**
 * Sets one line's quantity through Standard Actions; `0` removes it. For
 * steppers that have no form of their own. Send one line per call: the store
 * projects, tracks and rolls back each line on its own.
 */
export async function setCartLineQuantity(lineId: string, quantity: number) {
  const updateCart = window.Shopify?.actions?.updateCart;
  if (!updateCart || updateCart.isDefault?.()) {
    throw new Error("The cart is not ready yet");
  }
  return updateCart({ lines: [{ id: lineId, quantity }] });
}

/**
 * A `key` for `CartProvider` that changes once, when Shopify's Standard
 * Actions script finished loading after the cart store connected and left
 * `updateCart` unconfigured.
 *
 * The store configures `updateCart` with the theme's cart endpoint once, when
 * it connects, and never again. `entry.client.tsx` holds hydration until the
 * script has loaded, but only for a few seconds; a slower script would leave
 * the variant list and the quantity steppers failing for the whole visit.
 * Remounting the provider connects a new store, which configures it. Only
 * then, and only once. The new store is given no initial data and loads the
 * cart from `/api/cart`: changes made outside Standard Actions (a gift card,
 * through `postCartEndpoint`) do not configure `updateCart`, so the root
 * loader's cart may be behind by then. The cost is one remount of the page
 * below the provider, and a moment without the cart while it loads.
 */
export function useCartStoreKey(): number {
  const [key, setKey] = useState(0);
  useEffect(() => {
    const script = document.getElementById("shopify-standard-actions");
    if (!script) {
      return;
    }
    let cancelled = false;
    // Runs after the store's own attempt: the store waits for
    // DOMContentLoaded while the document is loading, then configures in a
    // promise; this waits for the same event, then a microtask.
    const check = () => {
      const settle = () =>
        queueMicrotask(() => {
          if (
            !cancelled &&
            window.Shopify?.actions?.updateCart?.isDefault?.()
          ) {
            setKey(1);
          }
        });
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", settle, { once: true });
      } else {
        settle();
      }
    };
    if (window.Shopify?.actions?.updateCart) {
      // Loaded already, possibly after the store connected.
      check();
      return () => {
        cancelled = true;
      };
    }
    script.addEventListener("load", check, { once: true });
    return () => {
      cancelled = true;
      script.removeEventListener("load", check);
    };
  }, []);
  return key;
}
