import { IMAGES_PLACEHOLDERS } from "@weaverse/hydrogen/react-router";
import type { CSSProperties } from "react";
import type { CollectionsQuery } from "~/routes/($locale).collections._index";
import { Image } from "~/components/image";
import Link from "~/components/link";
import type { ImageAspectRatio } from "~/types/image";
import { cn } from "~/utils/cn";
import { getProductCountLabel } from "~/utils/collection";
import { calculateAspectRatio } from "~/utils/image";

/** Exactly what the collections query returns, so no cast is needed. */
type CollectionCardData = CollectionsQuery["collections"]["nodes"][number];

interface CollectionCardProps {
  collection: CollectionCardData;
  imageAspectRatio: ImageAspectRatio;
  imageBorderRadius: number;
  titleColor?: string;
  countColor?: string;
  showProductCount?: boolean;
  cardBackgroundColor?: string;
  cardHoverBackgroundColor?: string;
  cardPadding?: number;
  cardBorderRadius?: number;
  loading?: HTMLImageElement["loading"];
}

function getCollectionImage(collection: CollectionCardData) {
  if (collection.image) {
    return collection.image;
  }

  const firstProductMedia =
    collection.fallbackProduct.nodes[0]?.media?.nodes[0];
  return firstProductMedia?.previewImage ?? null;
}

export function CollectionCard({
  collection,
  imageAspectRatio,
  imageBorderRadius,
  titleColor,
  countColor,
  showProductCount = true,
  cardBackgroundColor,
  cardHoverBackgroundColor,
  cardPadding,
  cardBorderRadius,
  loading,
}: CollectionCardProps) {
  // Read emptiness from the connection that exists to count, not from the
  // single-node one that exists to supply a fallback image.
  if (collection.productCount.nodes.length === 0) {
    return null;
  }

  const collectionImage = getCollectionImage(collection);
  const productCountLabel = getProductCountLabel(collection.productCount);

  return (
    <Link
      to={`/collections/${collection.handle}`}
      className={cn(
        "group flex flex-col gap-5 transition-colors duration-300",
        "bg-(--card-bg)",
        cardHoverBackgroundColor && "hover:bg-(--hover-bg)",
      )}
      style={
        {
          "--card-bg": cardBackgroundColor,
          ...(cardHoverBackgroundColor && {
            "--hover-bg": cardHoverBackgroundColor,
          }),
          padding: `${cardPadding}px`,
          borderRadius: `${cardBorderRadius}px`,
        } as CSSProperties
      }
      data-motion="fade-up"
    >
      {collectionImage ? (
        <div
          // `w-full` is what makes the image follow the column width. The card
          // is a column flex box, but the shared `Link` brings `items-center`
          // with it, so a child with no width of its own is sized to its
          // content rather than stretched. Content width here is the image's
          // own 300px, so above a 300px column the frame stopped growing: at
          // "Items per row" 3 it filled 76% of the card and at 2 only 49%,
          // leaving the card's background as a margin nobody asked for, while
          // 4, 5 and 6 looked right. The ratio itself was never wrong — it is
          // the size that stopped tracking. The placeholder branch below
          // already carried `w-full`; this one was missed.
          className="w-full overflow-hidden"
          style={{ borderRadius: `${imageBorderRadius}px` }}
        >
          <Image
            data={collectionImage}
            aspectRatio={calculateAspectRatio(
              collectionImage,
              imageAspectRatio,
            )}
            sizes="auto"
            loading={loading}
            className="transition-transform duration-300 group-hover:scale-105"
          />
        </div>
      ) : (
        <div
          className="w-full overflow-hidden bg-line-subtle"
          style={{ borderRadius: `${imageBorderRadius}px` }}
        >
          <Image
            data={{ url: IMAGES_PLACEHOLDERS.image }}
            aspectRatio={imageAspectRatio}
            sizes="auto"
            loading={loading}
            className="transition-transform duration-300 group-hover:scale-105"
          />
        </div>
      )}
      <div className="flex flex-col gap-1">
        <div className="w-fit">
          <h6
            className="font-normal text-[26px] line-clamp-1 leading-6"
            style={{ color: titleColor }}
          >
            {collection.title ?? "Title here"}
          </h6>
          <div
            className="h-[1px] w-0 transition-all duration-500 group-hover:w-full"
            style={{ backgroundColor: titleColor || "currentColor" }}
          />
        </div>
        {showProductCount && productCountLabel && (
          <span className="text-sm" style={{ color: countColor }}>
            {productCountLabel}
          </span>
        )}
      </div>
    </Link>
  );
}
