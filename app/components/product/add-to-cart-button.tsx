import { useState } from "react";
import { Button } from "~/components/button";
import {
  addCartLines,
  type CartLineAddition,
} from "~/components/cart/cart-store";
import { toggleCartDrawer } from "~/components/layout/cart-drawer";
import { cn } from "~/utils/cn";

/**
 * Adds `lines` to the cart through the cart store, and opens the drawer.
 *
 * Classic Hydrogen posted a `CartForm` to the theme's `/cart` action and sent
 * Shopify's add-to-cart analytics from this component. Hydrogen 2026.10 adds
 * through Standard Actions, which the cart store projects at once, and its
 * analytics report every confirmed cart change, adds included, so the
 * component no longer sends its own. `analytics` is still accepted so callers
 * do not change, and ignored.
 */
export function AddToCartButton({
  children,
  lines,
  className = "",
  width = "full",
  disabled,
  analytics: _analytics,
  ...props
}: {
  children: React.ReactNode;
  lines: (CartLineAddition & Record<string, unknown>)[];
  className?: string;
  width?: "auto" | "full";
  disabled?: boolean;
  analytics?: unknown;
  [key: string]: any;
}) {
  const [adding, setAdding] = useState(false);

  async function add() {
    // The drawer opens on the click, as before; the line shows in it at once
    // because the store projects it before Shopify answers.
    toggleCartDrawer(true);
    setAdding(true);
    try {
      await addCartLines(
        lines.map(({ merchandiseId, quantity, sellingPlanId, attributes }) => ({
          merchandiseId,
          quantity,
          ...(sellingPlanId ? { sellingPlanId } : {}),
          ...(attributes ? { attributes } : {}),
        })),
      );
    } catch (error) {
      // The store reports a refused line in its cart errors; this catches the
      // runtime not being ready, which nothing else would surface.
      console.error("[cart] add to cart failed:", error);
    } finally {
      setAdding(false);
    }
  }

  return (
    <Button
      type="button"
      className={cn(
        "hover:bg-(--btn-primary-bg) hover:text-(--btn-primary-text)",
        className,
      )}
      disabled={disabled ?? adding}
      onClick={add}
      {...props}
    >
      {children || "Add to cart"}
    </Button>
  );
}
