import {
  gql,
  type ShopifyScriptsI18n,
  type ShopifyScriptsShop,
  type StorefrontApi,
} from "@shopify/hydrogen";
import type { AppLoadContext, LoaderFunctionArgs } from "react-router";
import invariant from "tiny-invariant";
import type { EnhancedMenu } from "~/types/menu";
import { getLocaleSegment, localeCode } from "~/utils/locale";
import { seoPayload } from "~/utils/seo.server";

import { CACHE_DEFAULT } from "~/utils/cache";
import { hasField, unwrapStorefront } from "~/utils/storefront";
import { cartHandlers } from "~/.server/cart";
import { personalizeCartResponse } from "~/utils/cart";
/**
 * Load data necessary for rendering content above the fold. This is the critical data
 * needed to render the page. If it's unavailable, the whole page should 400 or 500 error.
 */
export async function loadCriticalData({
  request,
  context,
}: LoaderFunctionArgs) {
  const { localization } = context;

  // A prefix that is not a live locale must 404 rather than silently render
  // the default one, which would give every unknown path a 200.
  const requestedLocale = getLocaleSegment(new URL(request.url).pathname);
  if (
    requestedLocale &&
    !localization.availableLocales.some(
      (locale) => localeCode(locale) === requestedLocale,
    )
  ) {
    throw new Response("Unsupported locale", { status: 404 });
  }

  const [layout, swatchesConfigs, weaverseTheme, cart] = await Promise.all([
    getLayoutData(context),
    getSwatchesConfigs(context),
    // Add other queries here, so that they are loaded in parallel
    context.weaverse.loadThemeSettings(),
    // Seeds the cart store (`CartProvider` in root.tsx), so the cart renders
    // on the server. `request` carries only the cart this request may use
    // (see `server.ts`). Without a cart cookie Hydrogen answers `{cart:
    // null}` without asking Shopify.
    // The page then carries this buyer's cart, so it is marked personalized
    // and never stored by a shared cache (see `personalizeCartResponse`).
    cartHandlers
      .get({ storefrontClient: context.storefront, request })
      .then((result) =>
        personalizeCartResponse(context.storefront.requestContext, result.data),
      ),
  ]);

  const seo = seoPayload.root({ shop: layout.shop, url: request.url });

  const { storefront, env } = context;

  return {
    layout,
    seo,
    cart,
    shopifyScripts: getShopifyScriptsConfig(context, layout.shop.id),
    // From the context rather than `storefront.locale`: that one is resolved
    // from the URL alone, before Shopify has confirmed the locale is live.
    selectedLocale: localization.selectedLocale,
    availableLocales: localization.availableLocales,
    defaultLocale: localization.defaultLocale,
    weaverseTheme,
    googleGtmID: env.PUBLIC_GOOGLE_GTM_ID,
    swatchesConfigs,
    integrations: {
      klaviyo: Boolean(env.KLAVIYO_PRIVATE_API_TOKEN),
      judgeme: Boolean(
        env.JUDGEME_PRIVATE_API_TOKEN && env.PUBLIC_STORE_DOMAIN,
      ),
    },
  };
}

/**
 * Load data for rendering content below the fold. This data is deferred and will be
 * fetched after the initial page load. If it's unavailable, the page should still 200.
 * Make sure to not throw any errors here, as it will cause the page to 500.
 */
export function loadDeferredData({ context }: LoaderFunctionArgs) {
  const { customerAccount } = context;

  return {
    isLoggedIn: customerAccount.isLoggedIn(),
  };
}

async function getLayoutData({ storefront, env }: AppLoadContext) {
  const data = await storefront
    .graphql(LAYOUT_QUERY, {
      variables: {
        headerMenuHandle: "main-menu",
        footerMenuHandle: "footer",
      },
      cache: CACHE_DEFAULT,
    })
    .then(unwrapStorefront)
    .catch(console.error);

  invariant(data, "No data returned from Shopify API");

  /*
      Modify specific links/routes (optional)
      @see: https://shopify.dev/api/storefront/unstable/enums/MenuItemType
      e.g here we map:
        - /blogs/news -> /news
        - /blog/news/blog-post -> /news/blog-post
        - /collections/all -> /products
    */
  const customPrefixes = { CATALOG: "products" };

  const headerMenu = data?.headerMenu
    ? parseMenu(
        data.headerMenu,
        data.shop.primaryDomain.url,
        env,
        customPrefixes,
      )
    : undefined;

  const footerMenu = data?.footerMenu
    ? parseMenu(
        data.footerMenu,
        data.shop.primaryDomain.url,
        env,
        customPrefixes,
      )
    : undefined;

  return { shop: data.shop, headerMenu, footerMenu };
}

type Swatch = {
  id: string;
  name: string;
  value: string;
};

async function getSwatchesConfigs(context: AppLoadContext) {
  const { METAOBJECT_COLORS_TYPE: type } = context.env;
  if (!type) {
    return { colors: [], images: [] };
  }
  const { metaobjects } = await context.storefront
    .graphql(SWATCHES_QUERY, { variables: { type }, cache: CACHE_DEFAULT })
    .then(unwrapStorefront);
  const colors: Swatch[] = [];
  const images: Swatch[] = [];
  for (const { id, fields } of metaobjects.nodes) {
    const { value: color } = fields.find(({ key }) => key === "color") || {};
    const { reference: imageRef } =
      fields.find(({ key }) => key === "image") || {};
    const { value: name } = fields.find(({ key }) => key === "label") || {};
    if (imageRef) {
      const url = hasField(imageRef, "image") ? imageRef.image?.url : undefined;
      if (url) {
        images.push({ id, name, value: url });
      }
    } else if (color) {
      colors.push({ id, name, value: color });
    }
  }
  return { colors, images };
}

/*
  Recursively adds `to` and `target` attributes to links based on their url
  and resource type.
  It optionally overwrites url paths based on item.type
*/
function parseMenu(
  menu: MenuFragment,
  primaryDomain: string,
  env: Env,
  customPrefixes = {},
): EnhancedMenu | null {
  if (!menu?.items) {
    console.warn("Invalid menu passed to parseMenu");
    return null;
  }
  const parser = parseItem(primaryDomain, env, customPrefixes);
  const parsedMenu = {
    ...menu,
    items: menu.items.map(parser).filter(Boolean),
  } as EnhancedMenu;

  return parsedMenu;
}

/*
  Parse each menu link and adding, isExternal, to and target
*/
function parseItem(primaryDomain: string, env: Env, customPrefixes = {}) {
  return (
    item:
      | MenuFragment["items"][number]
      | MenuFragment["items"][number]["items"][number],
  ):
    | EnhancedMenu["items"][0]
    | EnhancedMenu["items"][number]["items"][0]
    | null => {
    if (!(item?.url && item?.type)) {
      console.warn("Invalid menu item.  Must include a url and type.");
      return null;
    }

    // extract path from url because we don't need the origin on internal to attributes
    const { host, pathname } = new URL(item.url);
    const isInternalLink =
      host === new URL(primaryDomain).host || host === env.PUBLIC_STORE_DOMAIN;
    const parsedItem = isInternalLink
      ? // internal links
        {
          ...item,
          isExternal: false,
          target: "_self",
          to: resolveToFromType({ type: item.type, customPrefixes, pathname }),
        }
      : // external links
        {
          ...item,
          isExternal: true,
          target: "_blank",
          to: item.url,
        };

    if ("items" in item) {
      return {
        ...parsedItem,
        items: item.items
          .map(parseItem(primaryDomain, env, customPrefixes))
          .filter(Boolean),
      } as EnhancedMenu["items"][number];
    }
    return parsedItem as EnhancedMenu["items"][number]["items"][number];
  };
}

function resolveToFromType(
  {
    customPrefixes,
    pathname,
    type,
  }: {
    customPrefixes: Record<string, string>;
    pathname?: string;
    type?: string;
  } = {
    customPrefixes: {},
  },
) {
  if (!(pathname && type)) {
    return "";
  }

  /*
    MenuItemType enum
    @see: https://shopify.dev/api/storefront/unstable/enums/MenuItemType
  */
  const defaultPrefixes = {
    BLOG: "blogs",
    COLLECTION: "collections",
    COLLECTIONS: "collections", // Collections All (not documented)
    FRONTPAGE: "frontpage",
    HTTP: "",
    PAGE: "pages",
    CATALOG: "collections/all", // Products All
    PRODUCT: "products",
    SEARCH: "search",
    SHOP_POLICY: "policies",
  };

  const pathParts = pathname.split("/");
  const handle = pathParts.pop() || "";
  const routePrefix: Record<string, string> = {
    ...defaultPrefixes,
    ...customPrefixes,
  };

  switch (type) {
    // special cases
    case "FRONTPAGE":
      return "/";
    case "ARTICLE": {
      const blogHandle = pathParts.pop();
      return routePrefix.BLOG
        ? `/${routePrefix.BLOG}/${blogHandle}/${handle}/`
        : `/${blogHandle}/${handle}/`;
    }
    case "COLLECTIONS":
      return `/${routePrefix.COLLECTIONS}`;
    case "SEARCH":
      return `/${routePrefix.SEARCH}`;
    case "CATALOG":
      return `/${routePrefix.CATALOG}`;
    // common cases: BLOG, PAGE, COLLECTION, PRODUCT, SHOP_POLICY, HTTP
    default:
      return routePrefix[type]
        ? `/${routePrefix[type]}/${handle}`
        : `/${handle}`;
  }
}

const LAYOUT_QUERY = gql(`
  query layout(
    $country: CountryCode
    $language: LanguageCode
    $headerMenuHandle: String!
    $footerMenuHandle: String!
  ) @inContext(country: $country, language: $language) {
    shop {
      ...Shop
    }
    headerMenu: menu(handle: $headerMenuHandle) {
      ...Menu
    }
    footerMenu: menu(handle: $footerMenuHandle) {
      ...Menu
    }
  }
  fragment Shop on Shop {
    id
    name
    description
    primaryDomain {
      url
    }
    brand {
      logo {
        image {
          url
          width
          height
          altText
        }
      }
      coverImage {
        image {
          url
          width
          height
          altText
        }
      }
    }
  }
  fragment MenuItem on MenuItem {
    id
    resourceId
    resource {
      ... on Collection {
        image {
          altText
          height
          id
          url
          width
        }
      }
      ... on Product {
        image: featuredImage {
          altText
          height
          id
          url
          width
        }
      }
    }
    tags
    title
    type
    url
  }

  fragment ChildMenuItem on MenuItem {
    ...MenuItem
  }
  fragment ParentMenuItem2 on MenuItem {
    ...MenuItem
    items {
      ...ChildMenuItem
    }
  }
  fragment ParentMenuItem on MenuItem {
    ...MenuItem
    items {
      ...ParentMenuItem2
    }
  }
  fragment Menu on Menu {
    id
    items {
      ...ParentMenuItem
    }
  }
`);

const SWATCHES_QUERY = gql(`
  query swatches($type: String!) {
    metaobjects(first: 250, type: $type) {
      nodes {
        id
        fields {
          key
          value
          reference {
            ... on MediaImage {
              image {
                id
                altText
                url: url(transform: { maxWidth: 300 })
                width
                height
              }
            }
          }
        }
      }
    }
  }
`);

// Result types of the documents above, as Hydrogen's `gql()` infers them.
export type LayoutQuery = StorefrontApi.ResultOf<typeof LAYOUT_QUERY>;
export type MenuFragment = NonNullable<LayoutQuery["headerMenu"]>;
export type ParentMenuItemFragment = MenuFragment["items"][number];
export type ChildMenuItemFragment = ParentMenuItemFragment["items"][number];
export type ShopFragment = LayoutQuery["shop"];
export type SwatchesQuery = StorefrontApi.ResultOf<typeof SWATCHES_QUERY>;

/**
 * The props of `<ShopifyScripts>` (replaces classic `getShopAnalytics` and
 * the `<Analytics.Provider>` consent config). Per market, never per shopper.
 *
 * - `shopId`: the numeric `SHOP_ID` when set, else the Shop GID from the
 *   layout query (the analytics bus normalizes both).
 * - Without a `PUBLIC_STOREFRONT_ID` there is nothing to attribute Hydrogen
 *   channel analytics to: the channel is `headless` and Shopify's analytics
 *   script is not loaded.
 * - `consent`: `no-banner`, as classic `withPrivacyBanner: false` was: only
 *   the Customer Privacy API loads, no Shopify banner.
 */
function getShopifyScriptsConfig(
  { storefront, env }: AppLoadContext,
  shopGid: string,
) {
  const storefrontId = env.PUBLIC_STOREFRONT_ID || "";
  const shop: ShopifyScriptsShop = {
    shopId: env.SHOP_ID || shopGid,
    storefrontId,
    myshopifyDomain: env.PUBLIC_STORE_DOMAIN,
  };
  const i18n: ShopifyScriptsI18n = {
    country: storefront.locale.country,
    language: storefront.locale.language,
    pathPrefix: storefront.locale.pathPrefix,
    currency: storefront.locale.currency,
  };
  return {
    shop,
    i18n,
    channel: storefrontId ? ("hydrogen" as const) : ("headless" as const),
    shopifyAnalytics: storefrontId !== "",
    consent: { mode: "no-banner" as const },
  };
}
