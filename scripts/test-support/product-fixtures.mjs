/**
 * Product fixtures for `scripts/product-options.test.mjs`: seeded random
 * products in `PRODUCT_QUERY`'s shape (1–3 options, up to 4 values each, a
 * random subset of combinations existing and available, encoded the way the
 * Storefront API encodes `encodedVariantExistence`/`encodedVariantAvailability`,
 * some variants on another handle as in a combined listing, B2Bridge fields on
 * every variant).
 *
 * `product-options.golden.json` holds what classic
 * `@shopify/hydrogen-react@2026.4.3` returned for these products; regenerate it
 * with `scripts/test-support/product-options-golden.mjs` from a checkout that
 * still has that version installed.
 */
export const GOLDEN_SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);

export function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}
function encodeLevel(node) {
  const keys = [...node.keys()].sort((a, b) => a - b);
  if ([...node.values()].every((v) => v === null)) {
    return keys.join(" ");
  }
  return keys.map((k) => `${k}:${encodeLevel(node.get(k))},`).join("");
}
export function encode(combos) {
  if (!combos.length) {
    return "";
  }
  const root = new Map();
  for (const c of combos) {
    let n = root;
    c.forEach((v, i) => {
      if (i === c.length - 1) {
        if (!n.has(v)) {
          n.set(v, null);
        }
      } else {
        if (!n.get(v)) {
          n.set(v, new Map());
        }
        n = n.get(v);
      }
    });
  }
  return `v1_${encodeLevel(root)}`;
}
export function makeProduct(seed) {
  const r = rng(seed);
  const optionCount = 1 + Math.floor(r() * 3);
  const names = ["Color", "Size", "Material"].slice(0, optionCount);
  const values = names.map((n) =>
    Array.from({ length: 1 + Math.floor(r() * 4) }, (_, i) => `${n}-${i}`),
  );
  let combos = [[]];
  for (const vs of values) {
    combos = combos.flatMap((c) => vs.map((_, i) => [...c, i]));
  }
  const existing = combos.filter(() => r() < 0.75);
  if (!existing.length) {
    existing.push(combos[0]);
  }
  const available = existing.filter(() => r() < 0.6);
  const handle = `p-${seed}`;
  const otherHandle = `q-${seed}`;
  const variant = (c, i) => ({
    id: `gid://shopify/ProductVariant/${seed * 1000 + i}`,
    availableForSale: available.includes(c),
    price: { amount: `${10 + i}.00`, currencyCode: "CAD" },
    b2bOriginalPrice: { amount: `${20 + i}.00`, currencyCode: "CAD" },
    quantityRule: { minimum: 1, increment: 1, maximum: null },
    product: { handle: r() < 0.1 ? otherHandle : handle },
    selectedOptions: c.map((v, k) => ({ name: names[k], value: values[k][v] })),
  });
  const variants = existing.map(variant);
  const pick = () => variants[Math.floor(r() * variants.length)];
  const selected = r() < 0.9 ? pick() : null;
  const adjacent = variants.filter(() => r() < 0.5);
  return {
    handle,
    encodedVariantExistence: encode(existing),
    encodedVariantAvailability: encode(available),
    options: names.map((n, k) => ({
      name: n,
      optionValues: values[k].map((v, i) => {
        const first = variants.find((x) => x.selectedOptions[k].value === v);
        return {
          name: v,
          swatch: null,
          firstSelectableVariant: r() < 0.9 ? (first ?? null) : null,
        };
      }),
    })),
    selectedOrFirstAvailableVariant: selected,
    adjacentVariants: adjacent,
  };
}
