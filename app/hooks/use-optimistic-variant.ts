import { useEffect, useState } from "react";
import { useNavigation } from "react-router";

/**
 * Local port of classic Hydrogen's `useOptimisticVariant`, from
 * `@shopify/hydrogen@2026.4.5` (MIT licensed, © Shopify Inc.). Hydrogen
 * 2026.10 no longer exports it.
 *
 * While a navigation to another option selection is loading, returns the
 * loaded variant that matches the target URL's option params, marked
 * `isOptimistic`, so the page updates before the loader answers; otherwise
 * `selectedVariant`. The matched variant is spread from the object the loader
 * returned, so anything written onto it there (B2Bridge prices) comes along.
 * The logic is unchanged from the original; only types and this note are
 * added (`reportError` becomes `console.error`).
 */
/** Same as the original's `OptimisticVariant`. */
export type OptimisticVariant<T> = T & { isOptimistic?: boolean };

type VariantWithOptions = {
  selectedOptions?: { name: string; value: string }[] | null;
};

// Typed as the original's declaration: the variants are loose, the result has
// the selected variant's type.
export function useOptimisticVariant<SelectedVariant, Variants>(
  selectedVariant: SelectedVariant,
  variants: Variants,
): OptimisticVariant<SelectedVariant> {
  const navigation = useNavigation();
  const [resolvedVariants, setResolvedVariants] = useState<
    VariantWithOptions[]
  >([]);

  useEffect(() => {
    Promise.resolve(variants)
      .then((productWithVariants) => {
        if (productWithVariants) {
          setResolvedVariants(
            // oxlint-disable-next-line unicorn/no-instanceof-array -- as in the original
            productWithVariants instanceof Array
              ? productWithVariants
              : (
                  productWithVariants as {
                    product?: { variants?: { nodes?: VariantWithOptions[] } };
                  }
                ).product?.variants?.nodes || [],
          );
        }
      })
      .catch((error) => {
        console.error(
          new Error(
            "[h2:error:useOptimisticVariant] An error occurred while resolving the variants for the optimistic product hook.",
            { cause: error },
          ),
        );
      });
    // oxlint-disable-next-line react/exhaustive-deps -- Same dependency as the original: the variants' content, not identity.
  }, [JSON.stringify(variants)]);

  if (navigation.state === "loading") {
    const queryParams = new URLSearchParams(navigation.location.search);
    let reportedError = false;
    const matchingVariant = resolvedVariants.find((variant) => {
      if (!variant.selectedOptions) {
        if (!reportedError) {
          reportedError = true;
          console.error(
            new Error(
              "[h2:error:useOptimisticVariant] The optimistic product hook requires your product query to include variants with the selectedOptions field.",
            ),
          );
        }
        return false;
      }
      return variant.selectedOptions.every((option) => {
        return queryParams.get(option.name) === option.value;
      });
    });
    if (matchingVariant) {
      return {
        ...matchingVariant,
        isOptimistic: true,
      } as OptimisticVariant<SelectedVariant>;
    }
  }
  return selectedVariant as OptimisticVariant<SelectedVariant>;
}
