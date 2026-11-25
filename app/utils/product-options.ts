/* oxlint-disable -- Verbatim port of hydrogen-react 2026.4.3 (see below), kept
   as the original so scripts/product-options.test.mjs can hold it to it. */
/**
 * Local port of classic hydrogen-react's product option helpers:
 * `getProductOptions`, `getAdjacentAndFirstAvailableVariants`,
 * `mapSelectedProductOptionToObject` (`src/getProductOptions.ts`) and the
 * encoded variant decoder they use (`src/optionValueDecoder.ts`), from
 * `@shopify/hydrogen-react@2026.4.3`, MIT licensed, © Shopify Inc.
 *
 * Hydrogen 2026.10 replaces them with its product form store. Maison keeps the
 * classic, URL-driven selection instead: every option change still re-runs the
 * product loader, which is where B2Bridge prices are written onto the
 * variants, and quick shop and the single-product section keep choosing
 * variants locally. The logic is unchanged from the original; only types and
 * this note are added. `scripts/product-options.test.mjs` holds it to the
 * original's results on product fixtures.
 */

import type {
  Product,
  ProductOption,
  ProductOptionValue,
  ProductVariant,
  SelectedOption,
} from "@shopify/hydrogen/storefront-api-types";

/** Same as the original's `RecursivePartial`. */
export type RecursivePartial<T> = {
  [P in keyof T]?: RecursivePartial<T[P]>;
};

type ProductOptionValueState = {
  variant: ProductVariant;
  handle: string;
  variantUriQuery: string;
  selected: boolean;
  exists: boolean;
  available: boolean;
  isDifferentProduct: boolean;
};

type MappedProductOptionValue = ProductOptionValue & ProductOptionValueState;

/** A product option with every value mapped to the variant it leads to. */
export type MappedProductOptions = Omit<ProductOption, "optionValues"> & {
  optionValues: MappedProductOptionValue[];
};

// The original is untyped inside: product data arrives as partial query
// results, and the public signatures below (copied from the original's
// declarations) are what callers see.
type Loose = any;

// ---------------------------------------------------------------------------
// optionValueDecoder.ts

const OPTION_VALUE_SEPARATOR = ",";
const V1_CONTROL_CHARS = {
  OPTION: ":",
  END_OF_PREFIX: ",",
  SEQUENCE_GAP: " ",
  RANGE: "-",
};

/**
 * Whether an option value combination is present in an encoded option value
 * string. Memoized by encoded field.
 */
export const isOptionValueCombinationInEncodedVariant = (() => {
  const decodedOptionValues = new Map<string, Set<string>>();
  return function (
    targetOptionValueCombination: number[],
    encodedVariantField: string,
  ): boolean {
    if (targetOptionValueCombination.length === 0) {
      return false;
    }
    if (!decodedOptionValues.has(encodedVariantField)) {
      const decodedOptionValuesSet = new Set<string>();
      for (const optionValue of decodeEncodedVariant(encodedVariantField)) {
        decodedOptionValuesSet.add(optionValue.join(OPTION_VALUE_SEPARATOR));
        for (let i = 0; i < optionValue.length; i++) {
          decodedOptionValuesSet.add(
            optionValue.slice(0, i + 1).join(OPTION_VALUE_SEPARATOR),
          );
        }
      }
      decodedOptionValues.set(encodedVariantField, decodedOptionValuesSet);
    }
    return Boolean(
      decodedOptionValues
        .get(encodedVariantField)
        ?.has(targetOptionValueCombination.join(OPTION_VALUE_SEPARATOR)),
    );
  };
})();

/** Decodes an encoded option value string into option value combinations. */
export function decodeEncodedVariant(encodedVariantField: string): number[][] {
  if (!encodedVariantField) {
    return [];
  }
  if (encodedVariantField.startsWith("v1_")) {
    return v1Decoder(stripVersion(encodedVariantField));
  }
  throw new Error("Unsupported option value encoding");
}

const stripVersion = (encodedVariantField: string) =>
  encodedVariantField.replace(/^v1_/, "");

function v1Decoder(encodedVariantField: string): number[][] {
  const tokenizer = /[ :,-]/g;
  let index = 0;
  let token: RegExpExecArray | null;
  const options: number[][] = [];
  const currentOptionValue: number[] = [];
  let depth = 0;
  let rangeStart: number | null = null;
  while ((token = tokenizer.exec(encodedVariantField))) {
    const operation = token[0];
    const optionValueIndex =
      Number.parseInt(encodedVariantField.slice(index, token.index)) || 0;
    if (rangeStart !== null) {
      for (; rangeStart < optionValueIndex; rangeStart++) {
        currentOptionValue[depth] = rangeStart;
        options.push([...currentOptionValue]);
      }
      rangeStart = null;
    }
    currentOptionValue[depth] = optionValueIndex;
    if (operation === V1_CONTROL_CHARS.RANGE) {
      rangeStart = optionValueIndex;
    } else if (operation === V1_CONTROL_CHARS.OPTION) {
      depth++;
    } else {
      if (
        operation === V1_CONTROL_CHARS.SEQUENCE_GAP ||
        (operation === V1_CONTROL_CHARS.END_OF_PREFIX &&
          encodedVariantField[token.index - 1] !==
            V1_CONTROL_CHARS.END_OF_PREFIX)
      ) {
        options.push([...currentOptionValue]);
      }
      if (operation === V1_CONTROL_CHARS.END_OF_PREFIX) {
        currentOptionValue.pop();
        depth--;
      }
    }
    index = tokenizer.lastIndex;
  }
  const encodingEndsWithIndex = encodedVariantField.match(/\d+$/g);
  if (encodingEndsWithIndex) {
    const finalValueIndex = Number.parseInt(encodingEndsWithIndex[0]);
    if (rangeStart != null) {
      for (; rangeStart <= finalValueIndex; rangeStart++) {
        currentOptionValue[depth] = rangeStart;
        options.push([...currentOptionValue]);
      }
    } else {
      options.push([finalValueIndex]);
    }
  }
  return options;
}

// ---------------------------------------------------------------------------
// getProductOptions.ts

function mapProductOptions(
  options: { name: string; optionValues?: { name: string }[] }[],
): Record<string, Record<string, number>> {
  return Object.assign(
    {},
    ...options.map((option) => {
      return {
        [option.name]: Object.assign(
          {},
          ...(option?.optionValues
            ? option.optionValues.map((value, index) => {
                return { [value.name]: index };
              })
            : []),
        ),
      };
    }),
  );
}

/** `[{name: "Color", value: "Red"}]` → `{Color: "Red"}`. */
export function mapSelectedProductOptionToObject(
  options: Pick<SelectedOption, "name" | "value">[],
): Record<string, string> {
  return Object.assign(
    {},
    ...options.map((key) => {
      return { [key.name]: key.value };
    }),
  );
}

function mapSelectedProductOptionToObjectAsString(options: SelectedOption[]) {
  return JSON.stringify(mapSelectedProductOptionToObject(options));
}

function encodeSelectedProductOptionAsKey(
  selectedOption: SelectedOption[] | Record<string, string>,
) {
  if (Array.isArray(selectedOption)) {
    return JSON.stringify(
      Object.assign(
        {},
        ...selectedOption.map((option) => ({ [option.name]: option.value })),
      ),
    );
  }
  return JSON.stringify(selectedOption);
}

function buildEncodingArrayFromSelectedOptions(
  selectedOption: Record<string, string>,
  productOptionMappings: Record<string, Record<string, number>>,
): number[] {
  return Object.keys(selectedOption)
    .map((key) => {
      return productOptionMappings[key]
        ? productOptionMappings[key][selectedOption[key]]
        : null;
    })
    .filter((code): code is number => code !== null);
}

function mapVariants(variants: Loose[]): Record<string, Loose> {
  return Object.assign(
    {},
    ...variants.map((variant) => {
      return {
        [encodeSelectedProductOptionAsKey(variant.selectedOptions || [])]:
          variant,
      };
    }),
  );
}

const PRODUCT_INPUTS = [
  "options",
  "selectedOrFirstAvailableVariant",
  "adjacentVariants",
];
const PRODUCT_INPUTS_EXTRA = [
  "handle",
  "encodedVariantExistence",
  "encodedVariantAvailability",
];

function logErrorAndReturnFalse(key: string) {
  console.error(
    `[h2:error:getProductOptions] product.${key} is missing. Make sure you query for this field from the Storefront API.`,
  );
  return false;
}

function checkProductParam(product: Loose, checkAll = false): Loose {
  let validParam = true;
  const productKeys = Object.keys(product);
  for (const key of checkAll
    ? [...PRODUCT_INPUTS, ...PRODUCT_INPUTS_EXTRA]
    : PRODUCT_INPUTS) {
    if (!productKeys.includes(key)) {
      validParam = logErrorAndReturnFalse(key);
    }
  }
  if (product.options) {
    const firstOption = product?.options[0];
    if (checkAll && !firstOption?.name) {
      validParam = logErrorAndReturnFalse("options.name");
    }
    if (product?.options[0]?.optionValues) {
      let firstOptionValues = product.options[0].optionValues[0];
      if (checkAll && !firstOptionValues?.name) {
        validParam = logErrorAndReturnFalse("options.optionValues.name");
      }
      firstOptionValues = product.options[0].optionValues.filter(
        (value: { firstSelectableVariant?: unknown }) =>
          !!value?.firstSelectableVariant,
      )[0];
      if (firstOptionValues?.firstSelectableVariant) {
        validParam = checkProductVariantParam(
          firstOptionValues.firstSelectableVariant,
          "options.optionValues.firstSelectableVariant",
          validParam,
          checkAll,
        );
      }
    } else {
      validParam = logErrorAndReturnFalse("options.optionValues");
    }
  }
  if (product.selectedOrFirstAvailableVariant) {
    validParam = checkProductVariantParam(
      product.selectedOrFirstAvailableVariant,
      "selectedOrFirstAvailableVariant",
      validParam,
      checkAll,
    );
  }
  if (!!product.adjacentVariants && product.adjacentVariants[0]) {
    validParam = checkProductVariantParam(
      product.adjacentVariants[0],
      "adjacentVariants",
      validParam,
      checkAll,
    );
  }
  return validParam ? product : {};
}

function checkProductVariantParam(
  variant: Loose,
  key: string,
  currentValidParamState: boolean,
  checkAll: boolean,
) {
  let validParam = currentValidParamState;
  if (checkAll && !variant.product?.handle) {
    validParam = logErrorAndReturnFalse(`${key}.product.handle`);
  }
  if (variant.selectedOptions) {
    const firstSelectedOption = variant.selectedOptions[0];
    if (!firstSelectedOption?.name) {
      validParam = logErrorAndReturnFalse(`${key}.selectedOptions.name`);
    }
    if (!firstSelectedOption?.value) {
      validParam = logErrorAndReturnFalse(`${key}.selectedOptions.value`);
    }
  } else {
    validParam = logErrorAndReturnFalse(`${key}.selectedOptions`);
  }
  return validParam;
}

/**
 * The variants the product query loaded: `adjacentVariants`, each option
 * value's `firstSelectableVariant`, and `selectedOrFirstAvailableVariant`,
 * as one array. The variant objects are returned as they are, so anything
 * the loader wrote onto them (B2Bridge prices) comes along.
 */
export function getAdjacentAndFirstAvailableVariants(
  product: RecursivePartial<Product>,
): ProductVariant[] {
  const checkedProduct = checkProductParam(product);
  if (!checkedProduct.options) {
    return [];
  }
  const availableVariants: Record<string, ProductVariant> = {};
  checkedProduct.options.map((option: ProductOption) => {
    option.optionValues?.map((value: ProductOptionValue) => {
      if (value.firstSelectableVariant) {
        const variantKey = mapSelectedProductOptionToObjectAsString(
          value.firstSelectableVariant.selectedOptions as SelectedOption[],
        );
        availableVariants[variantKey] = value.firstSelectableVariant;
      }
    });
  });
  checkedProduct.adjacentVariants.map((variant: ProductVariant) => {
    const variantKey = mapSelectedProductOptionToObjectAsString(
      variant.selectedOptions as SelectedOption[],
    );
    availableVariants[variantKey] = variant;
  });
  const selectedVariant = checkedProduct.selectedOrFirstAvailableVariant;
  if (selectedVariant) {
    const variantKey = mapSelectedProductOptionToObjectAsString(
      selectedVariant.selectedOptions as SelectedOption[],
    );
    availableVariants[variantKey] = selectedVariant;
  }
  return Object.values(availableVariants);
}

/** A product's options, each value mapped to the variant it leads to. */
export function getProductOptions(
  product: RecursivePartial<Product>,
): MappedProductOptions[] {
  const checkedProduct = checkProductParam(product, true);
  if (!checkedProduct.options) {
    return [];
  }
  const {
    options,
    selectedOrFirstAvailableVariant: selectedVariant,
    adjacentVariants,
    encodedVariantExistence,
    encodedVariantAvailability,
    handle: productHandle,
  } = checkedProduct;
  const selectedOptionKeys = selectedVariant?.selectedOptions.map(
    (option: SelectedOption) => option.name,
  );
  const filteredOptions = options.filter((option: ProductOption) => {
    return selectedOptionKeys && selectedOptionKeys.indexOf(option.name) >= 0;
  });
  const productOptionMappings = mapProductOptions(options);
  const variants = mapVariants(
    selectedVariant ? [selectedVariant, ...adjacentVariants] : adjacentVariants,
  );
  const selectedOptions = mapSelectedProductOptionToObject(
    selectedVariant
      ? (selectedVariant.selectedOptions as SelectedOption[])
      : [],
  );
  return filteredOptions.map((option: ProductOption, optionIndex: number) => {
    return {
      ...option,
      optionValues: option.optionValues.map((value) => {
        const targetOptionParams: Loose = { ...selectedOptions };
        targetOptionParams[option.name] = value.name;
        const targetKey = encodeSelectedProductOptionAsKey(
          targetOptionParams || [],
        );
        const topDownKey = buildEncodingArrayFromSelectedOptions(
          targetOptionParams || [],
          productOptionMappings,
        ).slice(0, optionIndex + 1);
        const exists = isOptionValueCombinationInEncodedVariant(
          topDownKey,
          encodedVariantExistence || "",
        );
        const available = isOptionValueCombinationInEncodedVariant(
          topDownKey,
          encodedVariantAvailability || "",
        );
        const variant = variants[targetKey] || value.firstSelectableVariant;
        let variantOptionParam: Record<string, string> = {};
        if (variant) {
          variantOptionParam = mapSelectedProductOptionToObject(
            (variant.selectedOptions || []) as SelectedOption[],
          );
        }
        const searchParams = new URLSearchParams(variantOptionParam);
        const handle = variant?.product?.handle || productHandle;
        return {
          ...value,
          variant,
          handle,
          variantUriQuery: searchParams.toString(),
          selected: selectedOptions[option.name] === value.name,
          exists,
          available,
          isDifferentProduct: handle !== productHandle,
        };
      }),
    };
  });
}
