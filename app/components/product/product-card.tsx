import { mapSelectedProductOptionToObject } from "~/utils/product-options";
import type { MoneyV2 } from "@shopify/hydrogen/storefront-api-types";
import {
  useThemeSettings,
  useTranslation,
} from "@weaverse/hydrogen/react-router";
import clsx from "clsx";
import { useState } from "react";
import { useViewTransitionState } from "react-router";
import type {
  ProductCardFragment,
  ProductVariantFragment,
} from "~/graphql/fragments";
import { Image } from "~/components/image";
import { Link } from "~/components/link";
import { RevealUnderline } from "~/components/reveal-underline";
import { Spinner } from "~/components/spinner";
import { usePrefixPathWithLocale } from "~/hooks/use-prefix-path-with-locale";
import JudgemeStarsRating from "~/sections/main-product/judgeme-stars-rating";
import { isCombinedListing } from "~/utils/combined-listings";
import { calculateAspectRatio } from "~/utils/image";
import {
  BestSellerBadge,
  BundleBadge,
  NewBadge,
  SaleBadge,
  SoldOutBadge,
} from "./badges";
import { ProductCardOptions } from "./product-card-options";
import { QuickShopTrigger } from "./quick-shop";
import { VariantPrices } from "./variant-prices";
import { Money } from "~/components/money";

export function ProductCard({
  product,
  className,
  // Set by sections that fill their grid with placeholder products while the
  // merchant has not picked any. The card still has to look like a real one,
  // so only the interactions are dropped: the fake handle would otherwise
  // link to `/products/#`, load `/api/product/` with no handle from Quick
  // Shop, and fire a reviews request per card.
  placeholder = false,
}: {
  product: ProductCardFragment;
  className?: string;
  placeholder?: boolean;
}) {
  const { t } = useTranslation();
  const {
    pcardBorderRadius,
    pcardBackgroundColor,
    pcardShowImageOnHover,
    pcardImageRatio,
    pcardTitlePricesAlignment,
    pcardAlignment,
    pcardShowVendor,
    pcardShowReviews,
    pcardShowLowestPrice,
    pcardShowSalePrice,
    pcardEnableQuickShop,
    pcardShowQuickShopOnHover,
    pcardQuickShopButtonPlacement,
    pcardQuickShopButtonType,
    pcardQuickShopPanelType,
    pcardShowSaleBadge,
    pcardShowBundleBadge,
    pcardShowBestSellerBadge,
    pcardShowNewBadge,
    pcardShowOutOfStockBadge,
  } = useThemeSettings();

  const [selectedVariant, setSelectedVariant] =
    useState<ProductVariantFragment | null>(null);
  const [isImageLoading, setIsImageLoading] = useState(false);
  const productPageHref = usePrefixPathWithLocale(
    `/products/${product.handle}`,
  );
  const isTransitioning = useViewTransitionState(productPageHref);
  const { images, badges, priceRange } = product;
  const { minVariantPrice, maxVariantPrice } = priceRange;

  const firstVariant = product.selectedOrFirstAvailableVariant;
  const params = new URLSearchParams(
    mapSelectedProductOptionToObject(
      (selectedVariant || firstVariant)?.selectedOptions || [],
    ),
  );

  const isVertical = pcardTitlePricesAlignment === "vertical";
  const isBestSellerProduct = badges
    .filter(Boolean)
    .some(({ key, value }) => key === "best_seller" && value === "true");
  const isBundle = Boolean(product?.isBundle?.requiresComponents);

  let [image, secondImage] = images.nodes;
  if (selectedVariant?.image) {
    image = selectedVariant.image;
    const imageUrl = image.url;
    const imageIndex = images.nodes.findIndex(({ url }) => url === imageUrl);
    if (imageIndex > 0 && imageIndex < images.nodes.length - 1) {
      secondImage = images.nodes[imageIndex + 1];
    }
  }
  const imageWrapperClassName =
    "relative block aspect-(--pcard-image-ratio) overflow-hidden rounded-t-(--pcard-radius) bg-line-subtle";
  const imageContent = image && (
    <>
      {/* Loading skeleton overlay */}
      {isImageLoading && <Spinner />}
      <Image
        className={clsx([
          "absolute inset-0",
          // The zoom is keyed off the card, not the image, so it also
          // fires when the cursor is on the quick shop button below.
          // Tailwind v4 compiles `scale-105` to the `scale` property,
          // not `transform`, so that is what has to be transitioned.
          "transition-[opacity,scale] duration-300 group-hover:scale-105",
          pcardShowImageOnHover && secondImage && "group-hover:opacity-50",
          isTransitioning && "[&_img]:[view-transition-name:image-expand]",
        ])}
        sizes="(min-width: 64em) 25vw, (min-width: 48em) 30vw, 45vw"
        data={image}
        width={700}
        alt={image.altText || `Picture of ${product.title}`}
        loading="lazy"
        onLoad={() => setIsImageLoading(false)}
      />
      {pcardShowImageOnHover && secondImage && (
        <Image
          className={clsx([
            "absolute inset-0",
            "opacity-0 transition-[opacity,scale] duration-300",
            "group-hover:scale-105 group-hover:opacity-100",
          ])}
          sizes="auto"
          width={700}
          data={secondImage}
          alt={secondImage.altText || `Second picture of ${product.title}`}
          loading="lazy"
        />
      )}
    </>
  );

  return (
    <div
      className={clsx(
        "group rounded-(--pcard-radius) flex flex-col h-full",
        className,
      )}
      style={
        {
          backgroundColor: pcardBackgroundColor,
          "--pcard-radius": `${pcardBorderRadius}px`,
          "--pcard-image-ratio": calculateAspectRatio(image, pcardImageRatio),
        } as React.CSSProperties
      }
    >
      <div className="relative">
        {image &&
          (placeholder ? (
            <div className={imageWrapperClassName}>{imageContent}</div>
          ) : (
            <Link
              to={`/products/${product.handle}?${params.toString()}`}
              prefetch="intent"
              className={imageWrapperClassName}
            >
              {imageContent}
            </Link>
          ))}
        <div className="absolute top-2.5 right-2.5 flex gap-1">
          {isBundle && pcardShowBundleBadge && <BundleBadge />}
          {pcardShowSaleBadge && (
            <SaleBadge
              price={minVariantPrice as MoneyV2}
              compareAtPrice={maxVariantPrice as MoneyV2}
            />
          )}
          {pcardShowBestSellerBadge && isBestSellerProduct && (
            <BestSellerBadge />
          )}
          {pcardShowNewBadge && <NewBadge publishedAt={product.publishedAt} />}
          {pcardShowOutOfStockBadge && <SoldOutBadge />}
        </div>
        {pcardEnableQuickShop &&
          !placeholder &&
          pcardQuickShopButtonPlacement === "image" && (
            <QuickShopTrigger
              productHandle={product.handle}
              showOnHover={pcardShowQuickShopOnHover}
              buttonType={pcardQuickShopButtonType}
              placement="image"
            />
          )}
      </div>
      <div
        className={clsx(
          "product-card--content flex flex-col gap-3 py-4 text-sm",
          pcardBackgroundColor && "px-2",
          isVertical && [
            pcardAlignment === "left" && "text-left",
            pcardAlignment === "center" && "text-center",
            pcardAlignment === "right" && "text-right",
          ],
        )}
      >
        {pcardShowVendor && (
          <div className="text-body-subtle">{product.vendor}</div>
        )}
        {pcardShowReviews && !placeholder && (
          <JudgemeStarsRating
            productHandle={product.handle}
            ratingText="{{rating}} ({{total_reviews}} reviews)"
            errorText=""
          />
        )}
        <div
          className={clsx(
            "flex",
            isVertical
              ? [
                  "flex-col gap-1",
                  [
                    pcardAlignment === "left" && "items-start",
                    pcardAlignment === "center" && "items-center",
                    pcardAlignment === "right" && "items-end",
                  ],
                ]
              : "justify-between gap-4",
          )}
        >
          {placeholder ? (
            <span className="-mx-0.5 px-0.5 pb-1 font-semibold line-clamp-2 leading-normal">
              {product.title}
            </span>
          ) : (
            <Link
              to={`/products/${product.handle}?${params.toString()}`}
              prefetch="intent"
              className="-mx-0.5 px-0.5 pb-1 font-semibold line-clamp-2"
            >
              <RevealUnderline className="leading-normal group-hover:bg-size-[100%_1px]">
                {product.title}
              </RevealUnderline>
            </Link>
          )}
          {pcardShowLowestPrice || isCombinedListing(product) ? (
            <div className="flex gap-1">
              <span>{t("product.from")}</span>
              <Money withoutTrailingZeros data={minVariantPrice} />
              {isCombinedListing(product) && (
                <>
                  <span>–</span>
                  <Money withoutTrailingZeros data={maxVariantPrice} />
                </>
              )}
            </div>
          ) : (
            <VariantPrices
              variant={selectedVariant || firstVariant}
              showCompareAtPrice={pcardShowSalePrice}
            />
          )}
        </div>
        {/* <ProductCardOptions
          product={product}
          selectedVariant={selectedVariant}
          setSelectedVariant={(variant: ProductVariantFragment) => {
            // Only show loading if variant has a different image
            if (variant.image?.url !== selectedVariant?.image?.url) {
              setIsImageLoading(true);
            }
            setSelectedVariant(variant);
          }}
          className={clsx(
            isVertical && [
              pcardAlignment === "left" && "justify-start",
              pcardAlignment === "center" && "justify-center",
              pcardAlignment === "right" && "justify-end",
            ],
          )}
        /> */}
        {/* No placeholder when there is no volume pricing: an empty 12px box
            plus the column's own 12px gap left 24px of dead space between the
            price and the quick shop button. */}
        {(selectedVariant || firstVariant)?.quantityPriceBreaks?.nodes?.length >
          0 && (
          <div className="text-xs text-body-subtle inline-flex items-center gap-1.5">
            <span className="block size-1.5 bg-line rounded-full" />
            <span>{t("product.volumePricing")}</span>
          </div>
        )}
      </div>
      {pcardEnableQuickShop &&
        !placeholder &&
        pcardQuickShopButtonPlacement === "bottom" && (
          <div className="mt-auto w-full">
            <QuickShopTrigger
              productHandle={product.handle}
              showOnHover={pcardShowQuickShopOnHover}
              buttonType={pcardQuickShopButtonType}
              placement="bottom"
            />
          </div>
        )}
    </div>
  );
}
