import { createCartComponents } from "@shopify/hydrogen/react";
import { useRef } from "react";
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
  return updateCart({ lines });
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
