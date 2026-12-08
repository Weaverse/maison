import {
  createSchema,
  type WeaverseComponentProps,
  IMAGES_PLACEHOLDERS,
  useTranslation,
} from "@weaverse/hydrogen/react-router";
import { cva, type VariantProps } from "class-variance-authority";
import type { ArticleFragment } from "~/routes/($locale).blogs.$blogHandle.$articleHandle";
import { Image } from "~/components/image";
import { Link } from "~/components/link";
import { RevealUnderline } from "~/components/reveal-underline";
import { useAnimation } from "~/hooks/use-animation";
import { useSelectedLocale } from "~/hooks/use-locale";
import { useParentData } from "~/hooks/use-parent-data";
import type { ImageAspectRatio } from "~/types/image";
import { cn } from "~/utils/cn";
import { calculateAspectRatio } from "~/utils/image";
import { formatDate } from "~/utils/locale";
import type { ArticlesLoaderData } from ".";

// Rows need more air than columns: `gap-y-10` matches the blog listing grid
// in `blogs.tsx`, which this section sits beside. The Items gap setting keeps
// the columns, where it is the one that matters.
const variants = cva("grid gap-y-10", {
  variants: {
    mobileGridSize: {
      "1": "grid-cols-1",
      "2": "grid-cols-2",
      "3": "grid-cols-3",
    },
    desktopGridSize: {
      "3": "md:grid-cols-3",
      "4": "md:grid-cols-4",
      "5": "md:grid-cols-5",
      "6": "md:grid-cols-6",
    },
    gap: {
      0: "gap-x-0",
      4: "gap-x-1",
      8: "gap-x-2",
      12: "gap-x-3",
      16: "gap-x-4",
      20: "gap-x-5",
      24: "gap-x-6",
      28: "gap-x-7",
      32: "gap-x-8",
      36: "gap-x-9",
      40: "gap-x-10",
    },
  },
  defaultVariants: {
    mobileGridSize: "2",
    desktopGridSize: "4",
    gap: 16,
  },
});

interface ArticlesItemsProps
  extends VariantProps<typeof variants>, WeaverseComponentProps {
  ref?: React.Ref<HTMLDivElement>;
  imageAspectRatio: ImageAspectRatio;
  showAuthor: boolean;
  showDate: boolean;
  imageBorderRadius: number;
}

function ArticlesItems(props: ArticlesItemsProps) {
  const { t } = useTranslation();
  const {
    ref,
    gap,
    imageAspectRatio,
    showAuthor,
    showDate,
    imageBorderRadius,
    mobileGridSize,
    desktopGridSize,
    ...rest
  } = props;

  const [scope] = useAnimation(ref);

  // Settings live on the section's own state; see `collection-items.tsx`.
  const parentData = useParentData<{
    articlesToShow?: number;
    loaderData?: ArticlesLoaderData;
  }>();
  const data: ArticlesLoaderData = parentData?.loaderData;
  const itemsToShow = Number(parentData?.articlesToShow ?? 4);

  if (!data?.articles?.length) {
    return (
      <div
        ref={scope}
        {...rest}
        className={cn(variants({ mobileGridSize, desktopGridSize, gap }))}
      >
        {Array.from({ length: itemsToShow }).map((_, i) => (
          <div key={i} className="flex flex-col gap-5">
            {/* The placeholder follows the same setting as a real card;
                it used to hardcode 8px and disagree with it. */}
            <div
              className="w-full overflow-hidden bg-line-subtle"
              style={{ borderRadius: `${imageBorderRadius}px` }}
            >
              <Image
                data={{ url: IMAGES_PLACEHOLDERS.image }}
                aspectRatio="1/1"
                sizes="auto"
              />
            </div>
            <div className="flex flex-col gap-4">
              <h6 className="text-2xl leading-8 font-normal">
                {t("blog.titlePlaceholder")}
              </h6>
              <div className="flex flex-wrap gap-1 text-sm text-body-subtle">
                <span>{t("blog.datePlaceholder")} —</span>
                <span>{t("blog.authorPlaceholder")}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  const { articles, blogHandle } = data;

  return (
    <div
      ref={scope}
      {...rest}
      className={cn(variants({ mobileGridSize, desktopGridSize, gap }))}
    >
      {articles.slice(0, itemsToShow).map((article) => (
        <ArticleCard
          key={article.id}
          article={article}
          blogHandle={blogHandle}
          imageAspectRatio={imageAspectRatio}
          showAuthor={showAuthor}
          showDate={showDate}
          imageBorderRadius={imageBorderRadius}
        />
      ))}
    </div>
  );
}

function ArticleCard({
  article,
  blogHandle,
  imageAspectRatio,
  showAuthor,
  showDate,
  imageBorderRadius,
}: {
  article: ArticleFragment;
  blogHandle?: string;
  imageAspectRatio: ImageAspectRatio;
  showAuthor: boolean;
  showDate: boolean;
  imageBorderRadius: number;
}) {
  const locale = useSelectedLocale();
  return (
    <div className="group flex flex-col gap-5">
      {article.image && (
        <Link
          to={blogHandle ? `/blogs/${blogHandle}/${article.handle}` : "#"}
          className="flex flex-col"
        >
          <Image
            alt={article.image.altText || article.title}
            data={article.image}
            aspectRatio={calculateAspectRatio(article.image, imageAspectRatio)}
            sizes="auto"
            style={{ borderRadius: `${imageBorderRadius}px` }}
          />
        </Link>
      )}
      <div className="flex flex-col gap-4">
        <Link
          to={blogHandle ? `/blogs/${blogHandle}/${article.handle}` : "#"}
          className="inline-block"
        >
          <h6 className="text-2xl leading-8 font-normal line-clamp-5 lg:line-clamp-2">
            <RevealUnderline className="group-hover:bg-size-[100%_1px]">
              {article.title}
            </RevealUnderline>
          </h6>
        </Link>
        {(showDate || showAuthor) && (
          <div className="flex flex-wrap gap-1 text-sm text-body-subtle">
            {showDate && (
              <span>
                {formatDate(article.publishedAt, locale)}
                {showAuthor && " —"}
              </span>
            )}
            {showAuthor && <span>{article.author?.name}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

export default ArticlesItems;

export const schema = createSchema({
  type: "articles--items",
  title: "Articles items",
  settings: [
    {
      group: "Layout",
      inputs: [
        {
          type: "range",
          name: "gap",
          label: "Items gap",
          configs: {
            min: 0,
            max: 40,
            step: 4,
            unit: "px",
          },
          defaultValue: 16,
        },
        {
          type: "toggle-group",
          name: "mobileGridSize",
          label: "Items per row (mobile)",
          defaultValue: "2",
          configs: {
            options: [
              { value: "1", label: "1" },
              { value: "2", label: "2" },
              { value: "3", label: "3" },
            ],
          },
        },
        {
          type: "toggle-group",
          name: "desktopGridSize",
          label: "Items per row (desktop)",
          defaultValue: "4",
          configs: {
            options: [
              { value: "3", label: "3" },
              { value: "4", label: "4" },
              { value: "5", label: "5" },
              { value: "6", label: "6" },
            ],
          },
        },
      ],
    },
    {
      group: "Article card",
      inputs: [
        {
          type: "select",
          name: "imageAspectRatio",
          label: "Image aspect ratio",
          defaultValue: "1/1",
          configs: {
            options: [
              { value: "adapt", label: "Adapt to image" },
              { value: "1/1", label: "Square (1/1)" },
              { value: "3/4", label: "Square (3/4)" },
              { value: "16/9", label: "Square (16/9)" },
            ],
          },
          helpText:
            'Learn more about image <a href="https://developer.mozilla.org/en-US/docs/Web/CSS/aspect-ratio" target="_blank" rel="noopener noreferrer">aspect ratio</a> property.',
        },
        {
          type: "switch",
          name: "showAuthor",
          label: "Show author",
          defaultValue: true,
        },
        {
          type: "switch",
          name: "showDate",
          label: "Show date",
          defaultValue: true,
        },
        {
          type: "range",
          name: "imageBorderRadius",
          label: "Image border radius",
          defaultValue: 16,
          configs: {
            min: 0,
            max: 50,
            step: 1,
            unit: "px",
          },
        },
      ],
    },
  ],
});
