import {
  createSchema,
  type WeaverseComponentProps,
  IMAGES_PLACEHOLDERS,
  type WeaverseImage,
} from "@weaverse/hydrogen/react-router";
import type { VariantProps } from "class-variance-authority";
import { cva } from "class-variance-authority";
import { Image } from "~/components/image";

const variants = cva("relative overflow-hidden aspect-[16/9]", {
  variants: {
    borderRadius: {
      0: "",
      2: "rounded-xs",
      4: "rounded-sm",
      6: "rounded-md",
      8: "rounded-lg",
      10: "rounded-[10px]",
      12: "rounded-xl",
      14: "rounded-[14px]",
      16: "rounded-2xl",
      18: "rounded-[18px]",
      20: "rounded-[20px]",
    },
  },
  defaultVariants: {
    borderRadius: 4,
  },
});

interface LogoListItemProps
  extends WeaverseComponentProps, VariantProps<typeof variants> {
  src?: WeaverseImage;
  altText?: string;
  ref?: React.Ref<HTMLDivElement>;
}

const LogoListItem = (props: LogoListItemProps) => {
  const { ref, src, altText, borderRadius, children, ...rest } = props;

  // `typeof null === "object"`, so a cleared image would reach `Image` as
  // `data={null}` unless null is ruled out before the object branch.
  const imageData =
    src && typeof src === "object"
      ? src
      : {
          url: (typeof src === "string" && src) || IMAGES_PLACEHOLDERS.image,
          altText: altText || "",
        };

  return (
    <div ref={ref} {...rest} className={variants({ borderRadius })}>
      <Image
        data={imageData}
        className="w-full h-full object-cover"
        data-motion="slide-in"
        loading="lazy"
        width={400}
        sizes="(min-width: 640px) 16.67vw, 50vw"
      />
      {children}
    </div>
  );
};

export default LogoListItem;

export const schema = createSchema({
  type: "logo-list--item",
  title: "Logo",
  childTypes: [],
  settings: [
    {
      group: "Image",
      inputs: [
        {
          type: "image",
          name: "src",
          label: "Image",
        },
        {
          type: "text",
          name: "altText",
          label: "Alt text",
        },
        {
          type: "range",
          name: "borderRadius",
          label: "Border radius",
          defaultValue: 4,
          configs: {
            min: 0,
            max: 20,
            step: 2,
            unit: "px",
          },
        },
      ],
    },
  ],
});
