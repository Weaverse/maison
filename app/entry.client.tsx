import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { HydratedRouter } from "react-router/dom";

/** Longest hydration waits for Standard Actions; past it the page hydrates anyway. */
const STANDARD_ACTIONS_WAIT_MS = 3000;

/**
 * Resolves once Shopify's Standard Actions script has run (or failed, or the
 * wait is over).
 *
 * The cart store configures `window.Shopify.actions.updateCart` with the
 * theme's cart endpoint once, when `CartProvider` mounts, and does not try
 * again when that fails. React Router's hydration script is an async module
 * and can run before the Standard Actions module from Shopify's CDN (which
 * `<ShopifyScripts>` puts in the head) has finished loading. In a local
 * production preview that happened on every load measured: `updateCart`
 * existed but stayed Shopify's default, and every change sent through it
 * (the variant list, the quantity steppers) failed with "The cart is not
 * ready yet". Hydrating after the script's `load` event, it was configured
 * on every load measured. A script slower than the wait is caught by
 * `useCartStoreKey`, which remounts the cart store once it has loaded.
 */
function whenStandardActionsLoaded(): Promise<void> {
  const script = document.getElementById("shopify-standard-actions");
  if (!script || window.Shopify?.actions?.updateCart) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, STANDARD_ACTIONS_WAIT_MS);
    script.addEventListener("load", done, { once: true });
    script.addEventListener("error", done, { once: true });
  });
}

if (!window.location.origin.includes("webcache.googleusercontent.com")) {
  whenStandardActionsLoaded().then(() => {
    startTransition(() => {
      hydrateRoot(
        document,
        <StrictMode>
          <HydratedRouter />
        </StrictMode>,
      );
    });
  });
}
