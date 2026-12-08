import {
  CircleIcon,
  HandbagIcon,
  PlusIcon,
  TagIcon,
} from "@phosphor-icons/react";
import {
  type WeaverseComponentLoaderArgs,
  createSchema,
  type WeaverseComponentProps,
  type WeaverseProduct,
} from "@weaverse/hydrogen/react-router";
import type { CSSProperties } from "react";
import { PRODUCT_QUERY } from "~/graphql/queries";
import { ProductPopup } from "./product-popup";

import { CACHE_DEFAULT } from "~/utils/cache";
import { unwrapStorefront } from "~/utils/storefront";
export interface HotspotsItemData {
  icon: "circle" | "plus" | "bag" | "tag";
  iconSize: number;
  offsetX: number;
  offsetY: number;
  product: WeaverseProduct;
  popupWidth: number;
  showPrice: boolean;
  showViewDetailsLink: boolean;
  viewDetailsLinkText: string;
}

interface HotspotsItemProps
  extends
    WeaverseComponentProps<Awaited<ReturnType<typeof loader>>>,
    HotspotsItemData {
  ref: React.Ref<HTMLDivElement>;
}

const ICONS = {
  circle: CircleIcon,
  plus: PlusIcon,
  bag: HandbagIcon,
  tag: TagIcon,
};

export default function HotspotsItem(props: HotspotsItemProps) {
  const {
    ref,
    icon,
    iconSize,
    offsetX,
    offsetY,
    product,
    popupWidth,
    showPrice,
    showViewDetailsLink,
    viewDetailsLinkText,
    children,
    loaderData,
    ...rest
  } = props;
  const Icon = ICONS[icon];

  return (
    <div
      ref={ref}
      {...rest}
      className="-translate-x-1/2 -translate-y-1/2 absolute hover:z-1"
      style={
        {
          top: `${offsetY}%`,
          left: `${offsetX}%`,
          "--translate-x-ratio": offsetX > 50 ? 1 : -1,
          "--translate-y-ratio": offsetY > 50 ? 1 : -1,
          "--spot-size": `${iconSize + 16}px`,
        } as CSSProperties
      }
    >
      <div className="relative flex cursor-pointer">
        <span
          className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gray-700 opacity-75"
          style={{ animationDuration: "1500ms" }}
        />
        <span className="group relative inline-flex rounded-full bg-white p-2">
          <Icon style={{ width: iconSize, height: iconSize }} />
          <ProductPopup
            product={loaderData?.product}
            popupWidth={popupWidth}
            offsetX={offsetX}
            offsetY={offsetY}
            showPrice={showPrice}
            showViewDetailsLink={showViewDetailsLink}
            viewDetailsLinkText={viewDetailsLinkText}
          />
        </span>
      </div>
    </div>
  );
}

export const loader = async (
  args: WeaverseComponentLoaderArgs<HotspotsItemData>,
) => {
  const { weaverse, data } = args;
  const { storefront } = weaverse;
  if (!data?.product) {
    return null;
  }
  const productHandle = data.product.handle;
  const { product } = await storefront
    .graphql(PRODUCT_QUERY, {
      variables: {
        handle: productHandle,
        selectedOptions: [],
      },
      cache: CACHE_DEFAULT,
    })
    .then(unwrapStorefront);

  return { product };
};

export const schema = createSchema({
  type: "hotspots--item",
  title: "Hotspots item",
  settings: [
    {
      group: "Icon",
      inputs: [
        {
          type: "toggle-group",
          name: "icon",
          label: "Icon",
          configs: {
            options: [
              {
                label: "Circle",
                value: "circle",
                icon: "circle",
              },
              {
                label: "Plus",
                value: "plus",
                icon: "plus",
              },
              {
                label: "Bag",
                value: "bag",
                icon: "shopping-bag",
              },
              {
                label: "Tag",
                value: "tag",
                icon: "tag",
              },
            ],
          },
          defaultValue: "plus",
        },
        {
          type: "range",
          name: "iconSize",
          label: "Icon size",
          configs: {
            min: 16,
            max: 32,
            step: 2,
            unit: "px",
          },
          defaultValue: 20,
        },
        {
          type: "range",
          name: "offsetX",
          label: "Offset X",
          configs: {
            min: 0,
            max: 100,
            step: 1,
            unit: "%",
          },
          defaultValue: 50,
        },
        {
          type: "range",
          name: "offsetY",
          label: "Offset Y",
          configs: {
            min: 0,
            max: 100,
            step: 1,
            unit: "%",
          },
          defaultValue: 50,
        },
      ],
    },
    {
      group: "Product",
      inputs: [
        {
          type: "product",
          name: "product",
          label: "Product",
        },
        {
          type: "range",
          name: "popupWidth",
          label: "Popup width",
          configs: {
            min: 300,
            max: 600,
            step: 10,
            unit: "px",
          },
          defaultValue: 350,
          helpText: "For desktop devices only",
        },
        {
          type: "switch",
          name: "showPrice",
          label: "Show price",
          defaultValue: true,
        },
        {
          type: "switch",
          name: "showViewDetailsLink",
          label: "Show view details link",
          defaultValue: true,
        },
        {
          type: "text",
          name: "viewDetailsLinkText",
          label: "View details link text",
          defaultValue: "View full details",
          condition: (data: HotspotsItemData) => data.showViewDetailsLink,
        },
      ],
    },
  ],
});
