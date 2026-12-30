import {
  FacebookLogoIcon,
  PinterestLogoIcon,
  XLogoIcon,
} from "@phosphor-icons/react";
import {
  createSchema,
  isBrowser,
  useTranslation,
} from "@weaverse/hydrogen/react-router";
import { useLoaderData, useRouteLoaderData } from "react-router";
import {
  FacebookShareButton,
  PinterestShareButton,
  TwitterShareButton,
} from "react-share";
import type { ArticleQuery } from "~/routes/($locale).blogs.$blogHandle.$articleHandle";
import { Image } from "~/components/image";
import { layoutInputs, Section, type SectionProps } from "~/components/section";
import type { RootLoader } from "~/root";

interface BlogPostProps extends SectionProps {
  ref: React.Ref<HTMLElement>;
  showTags: boolean;
  showShareButtons: boolean;
}

export default function BlogPost(props: BlogPostProps) {
  const { t } = useTranslation();
  const { ref, showTags, showShareButtons, ...rest } = props;
  const { layout } = useRouteLoaderData<RootLoader>("root");
  const { article, blog, formattedDate } = useLoaderData<{
    article: ArticleQuery["blog"]["articleByHandle"];
    blog: ArticleQuery["blog"];
    formattedDate: string;
  }>();
  const { title, handle, image, contentHtml, author, tags } = article;
  if (article) {
    let domain = layout.shop.primaryDomain.url;
    if (isBrowser) {
      const origin = window.location.origin;
      if (!origin.includes("localhost")) {
        domain = origin;
      }
    }
    const { handle: blogHandle } = blog;
    const articleUrl = `${domain}/blogs/${blogHandle}/${handle}`;
    return (
      <Section ref={ref} {...rest}>
        {image && (
          <div className="w-full h-[600px]">
            <Image
              data={image}
              sizes="100vw"
              width={1920}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <div className="mx-auto px-5 py-6 md:px-20 md:py-20 lg:max-w-[728px] lg:px-0">
          <div className="flex flex-col gap-4">
            <h1 className="h3 leading-tight!">{title}</h1>

            <div className="flex flex-wrap gap-1 text-sm text-body-subtle py-4">
              {formattedDate && (
                <span>
                  {formattedDate}
                  {author?.name && " —"}
                </span>
              )}
              {author?.name && <span>{author.name}</span>}
            </div>
          </div>

          <article className="prose mt-4 max-w-full">
            <div className="mx-auto space-y-8 md:space-y-16">
              <div
                suppressHydrationWarning
                dangerouslySetInnerHTML={{ __html: contentHtml }}
              />

              {(showTags || showShareButtons) && (
                <>
                  <div className="mx-auto w-1/3 border-line-subtle border-t" />

                  <div className="flex flex-col items-center justify-between gap-2 md:flex-row">
                    {showTags && (
                      <div>
                        <strong>{t("blog.tags")}:</strong>
                        <span className="ml-2">{tags.join(", ")}</span>
                      </div>
                    )}
                    {showShareButtons && (
                      <div className="flex items-center gap-2">
                        <strong>{t("blog.share")}:</strong>
                        <FacebookShareButton url={articleUrl}>
                          <FacebookLogoIcon size={24} />
                        </FacebookShareButton>
                        <PinterestShareButton
                          url={articleUrl}
                          media={image?.url}
                        >
                          <PinterestLogoIcon size={24} />
                        </PinterestShareButton>
                        <TwitterShareButton url={articleUrl} title={title}>
                          <XLogoIcon size={24} />
                        </TwitterShareButton>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </article>
        </div>
      </Section>
    );
  }
  return <Section ref={ref} {...rest} />;
}

export const schema = createSchema({
  type: "blog-post",
  title: "Blog post",
  previewImage:
    "https://cdn.shopify.com/s/files/1/0762/8642/7358/files/maison-blog-post.v1.webp?v=1798428497",
  limit: 1,
  enabledOn: {
    pages: ["ARTICLE"],
  },
  settings: [
    {
      group: "Layout",
      inputs: layoutInputs.filter((input) => input.name !== "borderRadius"),
    },
    {
      group: "Article",
      inputs: [
        {
          type: "switch",
          label: "Show tags",
          name: "showTags",
          defaultValue: true,
        },
        {
          type: "switch",
          label: "Show share buttons",
          name: "showShareButtons",
          defaultValue: true,
        },
      ],
    },
  ],
});
