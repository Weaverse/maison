import { getI18nVariableNames } from "../../node_modules/@shopify/hydrogen/dist/client/i18n-variables.mjs";

/**
 * The variables Hydrogen's Storefront client actually sends: the caller's,
 * with `$country`/`$language` overwritten from the request's locale whenever
 * the document declares them (`buildVariables` in `@shopify/hydrogen`). A
 * mock that skipped this hid a Vietnam location being looked up as Canada.
 */
export function hydrogenVariables(document, variables, locale) {
  const sent = { ...variables };
  for (const name of getI18nVariableNames(String(document))) {
    sent[name] = locale[name];
  }
  return sent;
}
