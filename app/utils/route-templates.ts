import { defineShopifyRouteTemplates } from "@shopify/hydrogen";

/**
 * How Shopify resources map to the theme's routes. Hydrogen's request
 * handlers use this for `?variant=` product links and Shopify URL redirects,
 * and `ShopifyScripts` uses it to build links. Locale prefixes are never part
 * of a template; Hydrogen adds `locale.pathPrefix` itself.
 *
 * The theme's other routes already follow Shopify's paths. It has no
 * `/collections/:collectionHandle/products/:productHandle` route, so products
 * inside a collection resolve to the product page.
 */
export const routeTemplates = defineShopifyRouteTemplates({
  productInCollection: "/products/:productHandle",
});
