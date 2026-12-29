import { createSchema, useTranslation } from "@weaverse/hydrogen/react-router";
import { useLoaderData } from "react-router";
import type { PageDetailsQuery } from "~/routes/($locale).pages.$pageHandle";
import { Link } from "~/components/link";
import { layoutInputs, Section, type SectionProps } from "~/components/section";

interface PageProps extends SectionProps {
  ref: React.Ref<HTMLElement>;
}

export default function Page(props: PageProps) {
  const { t } = useTranslation();
  const { ref, ...rest } = props;
  const { page } = useLoaderData<PageDetailsQuery>();

  if (page) {
    return (
      <Section ref={ref} {...rest}>
        <div className="mb-4 flex items-center justify-center gap-2 text-body-subtle">
          <Link to="/" className="underline-offset-4 hover:underline">
            {t("navigation.home")}
          </Link>
          <span>/</span>
          <span>{t("search.pages")}</span>
          <span>/</span>
          <span>{page.title}</span>
        </div>
        <h1 className="h2 mb-8 text-center md:mb-16">{page.title}</h1>
        <div
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: page.body }}
          className="prose mx-auto max-w-3xl border-line-subtle border-t"
        />
      </Section>
    );
  }
  return <Section ref={ref} {...rest} />;
}

export const schema = createSchema({
  type: "page",
  title: "Page",
  previewImage:
    "https://cdn.shopify.com/s/files/1/0762/8642/7358/files/maison-page.v1.webp?v=1798453057",
  limit: 1,
  enabledOn: {
    pages: ["PAGE"],
  },
  settings: [
    {
      group: "Layout",
      inputs: layoutInputs.filter(
        (input) => input.name !== "gap" && input.name !== "borderRadius",
      ),
    },
  ],
});
