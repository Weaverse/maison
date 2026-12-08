import {
  createSchema,
  type WeaverseComponentProps,
} from "@weaverse/hydrogen/react-router";
import { useLoaderData } from "react-router";
import type { loader as productRouteLoader } from "~/routes/($locale).products.$productHandle";

interface ProductVendorProps extends WeaverseComponentProps {
  ref: React.Ref<HTMLDivElement>;
}

export default function ProductVendor(props: ProductVendorProps) {
  const { ref, ...rest } = props;
  const { product } = useLoaderData<typeof productRouteLoader>();

  if (!product?.vendor) {
    return null;
  }

  return (
    <div ref={ref} {...rest} className="empty:hidden">
      <span className="text-body-subtle">{product.vendor}</span>
    </div>
  );
}

export const schema = createSchema({
  type: "mp--vendor",
  title: "Vendor",
  limit: 1,
  enabledOn: {
    pages: ["PRODUCT"],
  },
  settings: [],
});
