// Body/UI typeface — supports weights 400-700
import "@fontsource/montserrat/400.css";
import "@fontsource/montserrat/500.css";
import "@fontsource/montserrat/600.css";
import "@fontsource/montserrat/700.css";
// Heading typeface — ships a single 400 weight
import "@fontsource/belleza/400.css";
import { TooltipProvider } from "@radix-ui/react-tooltip";
import { ShopifyScripts } from "@shopify/hydrogen/react";
import {
  useThemeSettings,
  useTranslation,
  withWeaverse,
} from "@weaverse/hydrogen/react-router";
import type { CSSProperties } from "react";
import type { LinksFunction, LoaderFunctionArgs, MetaArgs } from "react-router";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useNavigate,
  useRouteError,
  useRouteLoaderData,
} from "react-router";
import { B2BLocationProvider } from "./components/b2b/b2b-location-provider";
import { B2BLocationSelector } from "./components/b2b/b2b-location-selector";
import { Footer } from "./components/layout/footer";
import { Header } from "./components/layout/header";
import { ScrollingAnnouncement } from "./components/layout/scrolling-announcement";
import {
  NewsletterPopup,
  useShouldRenderNewsletterPopup,
} from "./components/newsletter-popup";
import { CartAnalytics, PageView } from "./components/root/analytics-views";
import { CustomAnalytics } from "./components/root/custom-analytics";
import { GenericError } from "./components/root/generic-error";
import { GlobalLoading } from "./components/root/global-loading";
import { NotFound } from "./components/root/not-found";
import styles from "./styles/app.css?url";
import { DEFAULT_LOCALE } from "./utils/const";
import { loadCriticalData, loadDeferredData } from "./utils/root.server";
import { GlobalStyle } from "./weaverse/style";
import { type SeoConfig, getSeoMeta } from "~/utils/seo-meta";
import { useNonce } from "~/utils/nonce";
import { CartProvider, useCartStoreKey } from "~/components/cart/cart-store";
import { routeTemplates } from "~/utils/route-templates";

export type RootLoader = typeof loader;

export const links: LinksFunction = () => {
  return [
    {
      rel: "preconnect",
      href: "https://cdn.shopify.com",
    },
    {
      rel: "preconnect",
      href: "https://shop.app",
    },
    { rel: "icon", type: "image/svg+xml", href: "/favicon.ico" },
  ];
};

export async function loader(args: LoaderFunctionArgs) {
  // Start fetching non-critical data without blocking time to first byte
  const deferredData = loadDeferredData(args);

  // Await the critical data required to render initial state of the page
  const criticalData = await loadCriticalData(args);

  return {
    ...deferredData,
    ...criticalData,
  };
}

export const meta = ({ data }: MetaArgs<typeof loader>) => {
  // Routes without their own meta render the root SEO, whose title is the
  // store name: skip the `%s | <store name>` template so it isn't doubled.
  // Routes that merge the root SEO still inherit the template.
  const seo = data?.seo as SeoConfig | undefined;
  return getSeoMeta(seo && { ...seo, titleTemplate: null });
};

export function ErrorBoundary({ error }: { error: Error }) {
  const routeError: { status?: number; data?: any } = useRouteError();
  const isRouteError = isRouteErrorResponse(routeError);

  let pageType = "page";

  if (isRouteError && routeError.status === 404) {
    pageType = routeError.data || pageType;
  }

  return isRouteError ? (
    routeError.status === 404 ? (
      <NotFound type={pageType} />
    ) : (
      <GenericError
        error={{ message: `${routeError.status} ${routeError.data}` }}
      />
    )
  ) : (
    <GenericError error={error instanceof Error ? error : undefined} />
  );
}

function RootLayout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const nonce = useNonce();
  const navigate = useNavigate();
  // Remounts the cart store once if Standard Actions loaded too late for it.
  const cartStoreKey = useCartStoreKey();
  const data = useRouteLoaderData<RootLoader>("root");
  const locale = data?.selectedLocale ?? DEFAULT_LOCALE;
  const { topbarHeight, topbarText } = useThemeSettings();
  const shouldShowNewsletterPopup = useShouldRenderNewsletterPopup();

  return (
    <html lang={locale.language}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        {/*
         * Shopify's runtime: the `window.Shopify` bootstrap, the analytics
         * bus (`window.Shopify.analytics`), the Customer Privacy API, Shopify
         * analytics and Standard Actions, which the cart store sends every
         * cart change through. First in the head, so the bus exists before
         * any route publishes and `window.Shopify` is created by plain
         * assignment before a third-party Shopify script (account.js, embeds)
         * could define it as non-configurable.
         *
         * WebMCP (browser AI agent tools, on by default) is off: Maison had
         * none, and its cart and checkout run through B2Bridge's rules.
         */}
        {data ? (
          <ShopifyScripts
            shop={data.shopifyScripts.shop}
            i18n={data.shopifyScripts.i18n}
            analytics={{ channel: data.shopifyScripts.channel }}
            shopifyAnalytics={data.shopifyScripts.shopifyAnalytics}
            consent={data.shopifyScripts.consent}
            routes={routeTemplates}
            navigate={navigate}
            webMcp={false}
            // The request's nonce on the server. In the browser `useNonce` has
            // none (`NonceProvider` renders on the server only); any string
            // keeps Hydrogen's `suppressHydrationWarning` on these tags, which
            // `undefined` would drop, and the browser hides the attribute.
            nonce={nonce ?? ""}
          />
        ) : null}
        <link rel="stylesheet" href={styles} />
        {/* The UCP profile, for AI shopping agents; also sent as a `Link`
            header on every page. Served by `app/.server/ucp-profile.ts`. */}
        <link rel="ucp" href="/.well-known/ucp" />
        <Meta />
        <Links />
        <GlobalStyle />
      </head>
      <body
        style={
          {
            opacity: 0,
            "--initial-topbar-height": `${topbarText ? topbarHeight : 0}px`,
          } as CSSProperties
        }
        className="bg-background text-body antialiased opacity-100! transition-opacity duration-300"
      >
        {data ? (
          <>
            <PageView />
            {/* Seeded with the cart the root loader read, so the cart and its
                count render on the server and do not flicker in. */}
            {/* A remounted store (`useCartStoreKey`) loads the cart from
                `/api/cart` instead: a change made outside Standard Actions
                (a gift card) may have left the loader's cart behind. */}
            <CartProvider
              key={cartStoreKey}
              initialData={cartStoreKey === 0 ? data.cart : undefined}
            >
              {/* Cart events from the store, as classic `<Analytics.Provider
                  cart>` derived them. */}
              <CartAnalytics />
              <B2BLocationProvider>
                <TooltipProvider disableHoverableContent>
                  <div
                    className="flex min-h-screen flex-col"
                    key={`${locale.language}-${locale.country}`}
                  >
                    <div className="">
                      <a href="#mainContent" className="sr-only">
                        {t("accessibility.skipToContent")}
                      </a>
                    </div>
                    <ScrollingAnnouncement />
                    <Header />
                    <main id="mainContent" className="grow">
                      {children}
                    </main>
                    <Footer />
                  </div>
                  {shouldShowNewsletterPopup && <NewsletterPopup />}
                  <B2BLocationSelector />
                </TooltipProvider>
              </B2BLocationProvider>
            </CartProvider>
            <CustomAnalytics />
          </>
        ) : (
          children
        )}
        <GlobalLoading />
        <ScrollRestoration nonce={nonce} />
        <Scripts nonce={nonce} />
      </body>
    </html>
  );
}

function App() {
  return <Outlet />;
}

// Wrap the layout rather than the route: `Header`, `Footer` and the cart
// drawer render here, outside `App`, and they need the Weaverse providers —
// `useTranslation` among them — in scope.
export const Layout = withWeaverse(RootLayout);

export default App;
