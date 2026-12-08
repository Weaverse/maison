import type { CustomerAccountDocument } from "@shopify/hydrogen/customer-account";
import type { I18nLocale } from "~/types/locale";
import { prefixPathWithLocale } from "~/utils/locale";

/**
 * Customer Account URLs shared by the server and the browser.
 *
 * Hydrogen's Customer Account handlers own `/account/login`,
 * `/account/authorize`, `/account/refresh` and `/account/logout`. They answer
 * with or without a locale prefix, so the locale travels in the query string
 * instead. Link to them with a plain `<a>`/`<form>`, never the router's
 * `<Link>`/`<Form>`: the handlers answer with a raw redirect that client-side
 * routing cannot follow.
 */
export const CUSTOMER_ACCOUNT_LOGIN_PATH = "/account/login";
export const CUSTOMER_ACCOUNT_LOGOUT_PATH = "/account/logout";

/**
 * The language Shopify's login page renders in, the way classic Hydrogen
 * built it from the request language: `en`, `vi`, `pt-BR`.
 */
function loginPageLocale(locale: Pick<I18nLocale, "language">): string {
  const [language, region] = locale.language.toLowerCase().split("_");
  return region ? `${language}-${region.toUpperCase()}` : language;
}

/**
 * The sign-in URL that brings the shopper back to `returnTo` in `locale`,
 * with Shopify's login page in the locale's language.
 *
 * `returnTo` is a same-origin path; it is localized here, so a locale-neutral
 * path (`/account`) and an already-prefixed one (`/vi-vn/account`) both work.
 */
export function customerAccountLoginPath(
  returnTo: string,
  locale: Pick<I18nLocale, "language" | "country">,
): string {
  const query = new URLSearchParams({
    return_to: prefixPathWithLocale(returnTo, locale),
    locale: loginPageLocale(locale),
  });
  return `${CUSTOMER_ACCOUNT_LOGIN_PATH}?${query.toString()}`;
}

/**
 * The action of a sign-out `<form method="post">`, returning the shopper to
 * the home page of the locale they signed out of.
 */
export function customerAccountLogoutPath(
  locale: Pick<I18nLocale, "language" | "country">,
): string {
  const query = new URLSearchParams({
    return_to: prefixPathWithLocale("/", locale),
  });
  return `${CUSTOMER_ACCOUNT_LOGOUT_PATH}?${query.toString()}`;
}

/** What a Customer Account API document built with `gql()` returns. */
export type CustomerAccountResultOf<Doc> =
  Doc extends CustomerAccountDocument<infer Result, infer _Vars, infer _Source>
    ? Result
    : never;
