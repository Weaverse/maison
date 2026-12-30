import { createSchema } from "@weaverse/hydrogen/react-router";
import type { SectionProps } from "~/components/section";
import { Section, sectionSettings } from "~/components/section";

interface ImageGalleryProps extends SectionProps {
  ref?: React.Ref<HTMLElement>;
}

function ImageGallery(props: ImageGalleryProps) {
  const { children, ref, ...rest } = props;
  return (
    <Section ref={ref} {...rest}>
      {children}
    </Section>
  );
}

export default ImageGallery;

export const schema = createSchema({
  type: "image-gallery",
  title: "Image gallery",
  previewImage:
    "https://cdn.shopify.com/s/files/1/0762/8642/7358/files/maison-image-gallery.v1.webp?v=1798428497",
  childTypes: ["subheading", "heading", "paragraph", "image-gallery--items"],
  settings: sectionSettings,
  presets: {
    children: [
      {
        type: "heading",
        content: "Image Gallery",
      },
      {
        type: "paragraph",
        content:
          "Showcase your chosen images. This visual focus will enhance user engagement and understanding of your offerings.",
      },
      {
        type: "image-gallery--items",
      },
    ],
  },
});
