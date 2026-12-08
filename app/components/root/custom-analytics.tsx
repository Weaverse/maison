import { type AnalyticsCart, AnalyticsEvent } from "@shopify/hydrogen";
import { useEffect } from "react";
import { useRouteLoaderData } from "react-router";
import type { RootLoader } from "~/root";
import { useNonce } from "~/utils/nonce";

let gtmDestinationAdded = false;

/**
 * Forwards analytics bus events to GTM's `dataLayer`: the same three pushes,
 * with the same fields, that classic `useAnalytics().subscribe` produced here.
 *
 * Registered once per page lifetime: re-adding a destination replays the
 * bus's retained events, which would push duplicates. The bus delivers to
 * destinations only while Shopify Customer Privacy allows analytics; classic
 * subscribers were called regardless.
 */
function addGtmDestination() {
  const bus = window.Shopify?.analytics;
  if (gtmDestinationAdded || !bus) {
    return;
  }
  gtmDestinationAdded = true;
  bus.addDestination({
    name: "gtm",
    setup({ subscribe }) {
      subscribe(AnalyticsEvent.PAGE_VIEWED, (data) => {
        window.dataLayer?.push({
          event: "page_viewed",
          page_url: data.url,
        });
      });
      subscribe(AnalyticsEvent.PRODUCT_VIEWED, (data) => {
        const product = data.products?.[0];
        window.dataLayer?.push({
          event: "product_viewed",
          product_id: product?.id,
          product_name: product?.title,
          // Classic payloads carried the amount as a string; the bus carries
          // the `MoneyV2`.
          product_price: priceAmount(product?.price),
          product_url: product?.url,
        });
      });
      subscribe(AnalyticsEvent.CART_UPDATED, (data) => {
        window.dataLayer?.push({
          event: "cart_updated",
          cart_id: data.cart?.id,
          cart_total: cartTotal(data.cart),
          cart_total_quantity: cartQuantity(data.cart),
        });
      });
    },
  });
}

function priceAmount(price: unknown) {
  if (price && typeof price === "object" && "amount" in price) {
    return (price as { amount?: string }).amount;
  }
  return price as string | undefined;
}

// The cart tracker passes the store's full `cost` through; the payload type
// only declares its currency codes.
function cartTotal(cart: AnalyticsCart | null) {
  const total = cart?.cost?.totalAmount as { amount?: string } | undefined;
  return total?.amount;
}

// The analytics cart has no `totalQuantity`; it is the sum of line quantities.
function cartQuantity(cart: AnalyticsCart | null) {
  if (!cart) {
    return undefined;
  }
  const lines =
    cart.lines.nodes ?? cart.lines.edges?.map(({ node }) => node) ?? [];
  return lines.reduce((total, line) => total + line.quantity, 0);
}

export function CustomAnalytics() {
  const nonce = useNonce();
  const rootData = useRouteLoaderData<RootLoader>("root");

  useEffect(() => {
    window.dataLayer = window.dataLayer || [];
    addGtmDestination();
  }, []);

  const id = rootData?.googleGtmID;
  if (!id) {
    return null;
  }

  // GTM itself loads as before: on every page, without waiting for consent.
  return (
    <>
      {/* Initialize GTM container */}
      <script
        nonce={nonce}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: `
              dataLayer = window.dataLayer || [];

              function gtag(){
                dataLayer.push(arguments)
              };

              gtag('js', new Date());
              gtag({'gtm.start': new Date().getTime(),event:'gtm.js'})
              gtag('config', "${id}");
          `,
        }}
      />

      {/* Load GTM script */}
      <script
        async
        nonce={nonce}
        src={`https://www.googletagmanager.com/gtm.js?id=${id}`}
      />
    </>
  );
}
