import { createSchema } from "@weaverse/hydrogen/react-router";
import clsx from "clsx";
import { useLoaderData } from "react-router";
import type { AllProductsQuery } from "~/routes/($locale).products._index";
import { BreadCrumb } from "~/components/breadcrumb";
import { variants } from "~/components/link";
import { ProductCard } from "~/components/product/product-card";
import { layoutInputs, Section, type SectionProps } from "~/components/section";
import { cn } from "~/utils/cn";
import { Pagination } from "~/components/pagination";

interface AllProductsProps extends SectionProps {
  ref: React.Ref<HTMLElement>;
  heading: string;
  prevPageText: string;
  nextPageText: string;
}

export default function AllProducts(props: AllProductsProps) {
  const { ref, heading, prevPageText, nextPageText, ...rest } = props;
  const { products } = useLoaderData<AllProductsQuery>();

  return (
    <Section ref={ref} {...rest} overflow="unset">
      <BreadCrumb page={heading} className="mb-4 justify-center" />
      <h4 className="mb-8 text-center font-medium lg:mb-20">{heading}</h4>
      <Pagination connection={products}>
        {({
          nodes,
          isLoading,
          NextLink,
          PreviousLink,
          hasNextPage,
          hasPreviousPage,
        }) => {
          return (
            <div className="flex w-full flex-col items-center gap-8">
              {hasPreviousPage && (
                <PreviousLink
                  className={cn("mx-auto", variants({ variant: "outline" }))}
                >
                  {isLoading ? "Loading..." : prevPageText}
                </PreviousLink>
              )}
              <div
                className={clsx([
                  "w-full gap-x-4 gap-y-6 lg:gap-y-10",
                  // One column up to `lg` left a single 975px card stretched
                  // across the width of a tablet, then four cards of 232px a
                  // pixel later. The count climbs with the theme's own
                  // breakpoints instead, so a card stays roughly card-sized
                  // the whole way up.
                  "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4",
                ])}
              >
                {nodes.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
              {hasNextPage && (
                <NextLink
                  className={cn("mx-auto", variants({ variant: "outline" }))}
                >
                  {isLoading ? "Loading..." : nextPageText}
                </NextLink>
              )}
            </div>
          );
        }}
      </Pagination>
    </Section>
  );
}

export const schema = createSchema({
  type: "all-products",
  title: "All products",
  previewImage:
    "https://cdn.shopify.com/s/files/1/0762/8642/7358/files/maison-all-products.v1.webp?v=1798453057",
  limit: 1,
  enabledOn: {
    pages: ["ALL_PRODUCTS"],
  },
  settings: [
    {
      group: "Layout",
      inputs: [
        ...layoutInputs.filter(
          (inp) =>
            inp.name !== "divider" &&
            inp.name !== "borderRadius" &&
            inp.name !== "gap",
        ),
      ],
    },
    {
      group: "All products",
      inputs: [
        {
          type: "text",
          name: "heading",
          label: "Heading",
          defaultValue: "All Products",
          placeholder: "All Products",
        },
        {
          type: "text",
          name: "prevPageText",
          label: "Previous page text",
          defaultValue: "↑ Load previous",
          placeholder: "↑ Load previous",
        },
        {
          type: "text",
          name: "nextPageText",
          label: "Next page text",
          defaultValue: "Load more ↓",
          placeholder: "Load more ↓",
        },
      ],
    },
  ],
});
