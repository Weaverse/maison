import { HandbagSimpleIcon, XIcon } from "@phosphor-icons/react";
import * as Dialog from "@radix-ui/react-dialog";
import * as VisuallyHidden from "@radix-ui/react-visually-hidden";
import {
  useThemeSettings,
  useTranslation,
} from "@weaverse/hydrogen/react-router";
import clsx from "clsx";
import { useEffect, useState } from "react";
import { useFetcher } from "react-router";
import type { ProductQuery } from "~/graphql/queries";
import { Button, type ButtonStyleProps } from "~/components/button";
import { B2BPricingProvider } from "~/components/cart/b2b-cart-pricing";
import { Link } from "~/components/link";
import { ProductMedia } from "~/components/product/product-media";
import { useSelectedLocale } from "~/hooks/use-locale";
import { usePrefixPathWithLocale } from "~/hooks/use-prefix-path-with-locale";
import {
  VARIANT_GRID_DESKTOP,
  VARIANT_GRID_DESKTOP_COMPACT,
  VARIANT_GRID_TABLET,
} from "~/sections/variant-list/grid";
import { Subtotal } from "~/sections/variant-list/subtotal";
import { VariantRow } from "~/sections/variant-list/variant-row";
import { formatNumber } from "~/utils/locale";

interface QuickViewData {
  product: NonNullable<ProductQuery["product"]>;
  storeDomain: string;
}

export function QuickShop({
  data,
}: {
  data: QuickViewData;
  panelType?: "modal" | "drawer";
}) {
  const locale = useSelectedLocale();
  const { t } = useTranslation();
  const { bundleBadgeColor } = useThemeSettings();
  const { product } = data || {};

  const variants = product?.variants?.nodes || [];
  const firstImage = product?.media?.nodes?.[0];
  const sellingPlanGroups = product?.sellingPlanGroups || { nodes: [] };

  const priceRange = product?.priceRange;
  const minPrice = priceRange?.minVariantPrice?.amount;
  const maxPrice = priceRange?.maxVariantPrice?.amount;
  const currencyCode = priceRange?.minVariantPrice?.currencyCode || "USD";

  const formatPrice = (amount: string) => {
    return formatNumber(Number.parseFloat(amount), locale, {
      style: "currency",
      currency: currencyCode,
    });
  };

  return (
    <div className="bg-background p-6 md:p-10">
      <div className="mb-6 flex flex-col gap-8 md:flex-row md:gap-12">
        <div // On a phone the media runs the full width, so it has to start below the
          // close button rather than beside it — the button spans 16px to 36px
          // from the top of the panel. 24px of panel padding plus this margin
          // clears it by 4px, which is as tight as the band above the image
          // can go without the two overlapping.
          className="mt-4 md:mt-0 aspect-square w-full md:w-[200px] flex-shrink-0 overflow-hidden rounded-2xl bg-line-subtle"
        >
          {firstImage && (
            <ProductMedia
              mediaLayout="slider"
              media={[firstImage]}
              selectedVariant={variants[0]}
              showThumbnails={false}
            />
          )}
        </div>
        <div className="flex flex-col gap-3 justify-between max-h-full">
          <div className="space-y-2.5">
            {/* The title goes to the product the way the title on a card
                does. "View full details" below leads to the same page, but a
                shopper reaching for the heading should not have to find it. */}
            <h3 className="text-3xl font-normal leading-tight">
              <Link
                to={`/products/${product.handle}`}
                prefetch="intent"
                className="inline"
              >
                {product.title}
              </Link>
            </h3>
            <div className="flex items-center gap-2 text-body-subtle">
              <span className="text-sm">{t("product.from")}</span>
              <span>
                {minPrice === maxPrice
                  ? formatPrice(minPrice)
                  : `${formatPrice(minPrice)} - ${formatPrice(maxPrice)}`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: bundleBadgeColor }}
              />
              <span className="text-xs text-body-subtle">
                {t("search.inStock")}
              </span>
            </div>
          </div>
          <Link
            to={`/products/${product.handle}`}
            prefetch="intent"
            variant="underline"
            className="w-fit text-sm text-body-subtle"
          >
            {t("product.viewFullDetails")}
          </Link>
        </div>
      </div>

      <div className="space-y-6">
        <div className="space-y-6">
          {/* mobile header */}
          <div className="border-b border-line-subtle py-3 md:hidden">
            <div className="text-sm font-semibold uppercase text-body-subtle">
              {t("product.variants")}
            </div>
          </div>
          {/* tablet header — same template as `VariantRow`'s tablet grid. */}
          <div
            className={clsx(
              "hidden gap-6 border-b border-line-subtle py-3 text-body-subtle md:grid xl:hidden",
              VARIANT_GRID_TABLET,
            )}
          >
            <div className="font-semibold text-base uppercase">
              {t("product.variant")}
            </div>
            <div className="font-semibold text-base uppercase text-center">
              {t("product.unitPrice")}
            </div>
            <div className="font-semibold text-base uppercase text-right">
              {t("product.variantPrice")}
            </div>
          </div>

          {/* desktop header */}
          {sellingPlanGroups?.nodes?.length > 0 ? (
            <div
              className={clsx(
                "hidden gap-6 border-b border-line-subtle py-3 text-body-subtle xl:grid",
                VARIANT_GRID_DESKTOP,
              )}
            >
              <div className="font-semibold text-base uppercase">
                {t("product.variant")}
              </div>
              <div className="font-semibold text-base uppercase text-center">
                {t("product.purchaseMethod")}
              </div>
              <div className="font-semibold text-base uppercase text-center">
                {t("product.quantity")}
              </div>
              <div className="font-semibold text-base uppercase text-center">
                {t("product.unitPrice")}
              </div>
              <div className="font-semibold text-base uppercase text-right">
                {t("product.variantPrice")}
              </div>
            </div>
          ) : (
            <div
              className={clsx(
                "hidden gap-6 border-b border-line-subtle py-3 text-body-subtle xl:grid",
                VARIANT_GRID_DESKTOP_COMPACT,
              )}
            >
              <div className="font-semibold text-base uppercase">
                {t("product.variant")}
              </div>
              <div className="font-semibold text-base uppercase text-center">
                {t("product.quantity")}
              </div>
              <div className="font-semibold text-base uppercase text-center">
                {t("product.unitPrice")}
              </div>
              <div className="font-semibold text-base uppercase text-right">
                {t("product.variantPrice")}
              </div>
            </div>
          )}
          {/* Same prices as the product page's own variant list. Without
              this the dialog falls back to Shopify's retail figures while the
              page behind it shows the buyer's wholesale ones. */}
          <B2BPricingProvider>
            <div className="space-y-10 md:space-y-6">
              {variants.map((variant) => (
                <VariantRow
                  key={variant.id}
                  variant={variant}
                  productId={product.id}
                  sellingPlanGroups={sellingPlanGroups}
                />
              ))}
            </div>
            <div className="sticky bottom-0 bg-background pb-6 px-6 md:pb-10 md:px-10 -mx-6 md:-mx-10 -mb-6 md:-mb-10">
              <Subtotal
                variants={variants}
                productId={product.id}
                hasPurchaseMethod={sellingPlanGroups?.nodes?.length > 0}
              />
            </div>
          </B2BPricingProvider>
        </div>
      </div>
    </div>
  );
}

export function QuickShopTrigger({
  productHandle,
  showOnHover = true,
  buttonType = "icon",
  buttonText,
  placement = "image",
  variant,
  className,
  buttonStyle,
}: {
  productHandle: string;
  showOnHover?: boolean;
  buttonType?: "icon" | "text";
  buttonText?: string;
  /**
   * Where the trigger sits. `image` and `bottom` carry the product card's two
   * positions; `custom` carries none of their classes and leaves the caller's
   * `className` to place and size the button on its own.
   */
  placement?: "image" | "bottom" | "custom";
  /** Overrides the variant each placement picks for itself. */
  variant?: "primary" | "secondary" | "outline" | "custom";
  /** Appended to the trigger's own classes. */
  className?: string;
  /** Colours for `variant="custom"`, where a section owns the button's look. */
  buttonStyle?: Partial<ButtonStyleProps>;
}) {
  const { t } = useTranslation();
  // Explicit text (if a caller ever passes one) wins; otherwise the label
  // comes from the catalogue, like every other translatable string.
  const triggerLabel = buttonText || t("product.selectOptions");
  const [open, setOpen] = useState(false);
  // Keyed by handle, so the answer for one product is never served for
  // another. Weaverse keys a section by its item id, which does not change
  // when the merchant picks a different product in the Studio, so this
  // trigger is not remounted and an unkeyed fetcher would keep the product it
  // loaded first — the dialog then offers a product the section is no longer
  // showing, and adds it to the cart. Keying it also means going back to a
  // product already loaded costs no request.
  const { load, data, state } = useFetcher<{
    product: ProductQuery["product"];
  }>({ key: `quick-shop:${productHandle}` });

  const [isFetching, setIsFetching] = useState(false);
  const isLoading = state === "loading" || isFetching;

  // A fetcher key is the dedupe boundary, not a guarantee: react-router hands
  // back whatever that key last held, so the handle is checked against the
  // answer before it is shown or opened.
  const cachedProduct =
    data?.product?.handle === productHandle ? data.product : undefined;

  useEffect(() => {
    if (isFetching && cachedProduct) {
      setIsFetching(false);
      setOpen(true);
    }
  }, [cachedProduct, isFetching]);

  // The fetcher moves to the new product's key on its own; these two flags are
  // this component's and would survive the switch. Left alone, a dialog open
  // on product A stays open against a key with nothing in it yet, showing an
  // empty panel. Reset while rendering rather than in an effect, so the
  // closed dialog is what gets painted instead of flashing the empty one.
  const [lastHandle, setLastHandle] = useState(productHandle);
  if (lastHandle !== productHandle) {
    setLastHandle(productHandle);
    setOpen(false);
    setIsFetching(false);
  }

  // Fetch through the locale-prefixed path: the product API prices the
  // variants in the market the request resolves to, so an unprefixed
  // load answers in the default market's currency regardless of the
  // page the dialog was opened from.
  const productApiPath = usePrefixPathWithLocale(
    `/api/product/${productHandle}`,
  );

  const handleOpen = () => {
    if (cachedProduct) {
      setOpen(true);
    } else {
      setIsFetching(true);
      load(productApiPath);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Button
        animate={false}
        variant={variant ?? (placement === "image" ? "secondary" : "outline")}
        onClick={handleOpen}
        loading={isLoading}
        {...buttonStyle}
        className={clsx(
          "group/quick-shop",
          placement === "image" && [
            // Compact only where it floats over the image. Under the card it
            // keeps the outline variant's own `px-6 py-[18px]`, which is the
            // height the design specifies.
            "h-10.5 p-3 leading-4",
            "absolute bottom-4",
            buttonType === "icon"
              ? "right-4 rounded-full shadow-xl"
              : "inset-x-4 shadow-xs",
            showOnHover &&
              "opacity-0 transition-opacity group-hover:opacity-100",
          ],
          placement === "bottom" && ["w-full shadow-xs"],
          className,
        )}
      >
        {buttonType === "icon" && placement === "image" ? (
          <>
            <HandbagSimpleIcon size={16} className="h-4 w-4" />
            <span className="w-0 overflow-hidden pl-0 text-base transition-all group-hover/quick-shop:w-9.5 group-hover/quick-shop:pl-2">
              {t("product.add")}
            </span>
          </>
        ) : (
          <span className="px-2">{triggerLabel}</span>
        )}
      </Button>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-10 bg-gray-900/50 [--fade-in-duration:150ms] data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out" />
        <Dialog.Content
          className={clsx(
            "quick-shop-dialog-content",
            "fixed inset-0 z-10 flex items-center overflow-x-hidden px-6",
            "backdrop-blur-xs data-[state=open]:animate-slide-up data-[state=closed]:animate-slide-down",
          )}
          onClick={(e) => {
            const target = e.target as HTMLElement;
            if (target.classList.contains("quick-shop-dialog-content")) {
              setOpen(false);
            }
          }}
          style={
            {
              "--slide-up-from": "20px",
              "--slide-up-duration": "300ms",
              "--slide-down-to": "20px",
            } as React.CSSProperties
          }
          aria-describedby={undefined}
        >
          {/* The close button belongs to this wrapper, not to the panel and
              not to the dialog. Anchored to the dialog it sat in the corner of
              the viewport, which only lined up with the panel on a wide
              screen; inside the panel it would scroll away with the content. */}
          <div className="relative mx-auto w-full max-w-7xl">
            <Dialog.Close asChild>
              <button
                type="button"
                // Closer to the corner on a phone. The media below it has to
                // clear the button, so every pixel the button sits lower is a
                // pixel of empty band above the image; from md up the media is
                // beside the text and the offset can stay at 24px.
                className="absolute top-4 right-4 z-10 flex items-center md:top-6 md:right-6"
                aria-label={t("product.closeQuickShop")}
              >
                <XIcon size={20} />
              </button>
            </Dialog.Close>
            <div
              style={{ maxHeight: "90vh" }}
              className={clsx(
                "h-auto w-full overflow-y-auto",
                "animate-slide-up rounded-2xl bg-white shadow-sm",
              )}
            >
              <VisuallyHidden.Root asChild>
                <Dialog.Title>{t("product.quickShopModal")}</Dialog.Title>
              </VisuallyHidden.Root>
              {cachedProduct && (
                <QuickShop
                  data={{ ...data, product: cachedProduct } as QuickViewData}
                />
              )}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
