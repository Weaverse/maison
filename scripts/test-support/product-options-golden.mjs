/**
 * Writes `product-options.golden.json`: classic hydrogen-react's results on
 * the fixtures, for `scripts/product-options.test.mjs` to hold the local port
 * (`app/utils/product-options.ts`) to.
 *
 *   node scripts/test-support/product-options-golden.mjs <path to hydrogen-react@2026.4.3>
 *
 * e.g. `../maison/node_modules/@shopify/hydrogen-react` from a checkout of
 * `main` before the Hydrogen 2026.10 migration.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { GOLDEN_SEEDS, makeProduct } from "./product-fixtures.mjs";

const root = resolve(process.argv[2] ?? "");
const { version } = JSON.parse(readFileSync(`${root}/package.json`, "utf8"));
if (version !== "2026.4.3") {
  throw new Error(`expected hydrogen-react 2026.4.3, found ${version}`);
}
const dist = pathToFileURL(`${root}/dist/browser-dev/`);
const options = await import(new URL("getProductOptions.mjs", dist));
const decoder = await import(new URL("optionValueDecoder.mjs", dist));

console.error = () => {};
const clone = (value) => JSON.parse(JSON.stringify(value));
const products = GOLDEN_SEEDS.map((seed) => {
  const product = makeProduct(seed);
  return {
    seed,
    productOptions: options.getProductOptions(clone(product)),
    adjacentAndFirstAvailable: options.getAdjacentAndFirstAvailableVariants(
      clone(product),
    ),
    decodedExistence: decoder.decodeEncodedVariant(
      product.encodedVariantExistence,
    ),
  };
});
writeFileSync(
  new URL("product-options.golden.json", import.meta.url),
  `${JSON.stringify({ source: `@shopify/hydrogen-react@${version}`, products })}\n`,
);
