import type { GraphQLFormattedError } from "@shopify/hydrogen";

/**
 * The data of a Storefront API result, or a thrown error when Shopify returned
 * GraphQL errors.
 *
 * Hydrogen 2026.10's `graphql()` returns `{ data, errors, headers }` instead of
 * throwing; classic `storefront.query()` threw on errors. The theme's loaders
 * were written against the throwing contract (a failed query becomes the
 * route's error boundary, never a half-rendered page), so they unwrap through
 * this. Code that can render with partial data reads `result.data` directly.
 */
export function unwrapStorefront<T>(result: {
  data?: T | null;
  errors?: readonly GraphQLFormattedError[];
}): T {
  if (result.errors?.length || !result.data) {
    const messages = result.errors?.map(({ message }) => message) ?? [
      "No data returned",
    ];
    throw new Error(`[storefront.graphql] ${messages.join("\n")}`);
  }
  return result.data;
}

/**
 * Narrows a Storefront API union to the members a query selected `key` on.
 *
 * Fields such as `nodes(ids:)`, `search` and metafield `reference` return a
 * union of every type they could hold; members the query did not select
 * fields on come back as `{ __typename?: ... }`. A query that selects
 * `... on Collection { id title }` can narrow its results with
 * `nodes.filter((node) => hasField(node, "title"))`.
 */
export function hasField<T, K extends string>(
  value: T,
  key: K,
): value is Extract<NonNullable<T>, Record<K, unknown>> {
  return typeof value === "object" && value !== null && key in value;
}
