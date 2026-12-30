import { createSchema, useTranslation } from "@weaverse/hydrogen/react-router";
import type { CSSProperties } from "react";
import { backgroundInputs } from "~/components/background-image";
import { Link } from "~/components/link";
import type { SectionProps } from "~/components/section";
import { layoutInputs, Section } from "~/components/section";
import { ArrowRight } from "~/components/view-all-button";

interface InstagramData {
  heading: string;
  handle: string;
  profileUrl: string;
  showViewMore: boolean;
  desktopColumns: number;
  itemsGap: number;
}

interface InstagramProps extends SectionProps, InstagramData {
  ref?: React.Ref<HTMLElement>;
}

/**
 * Where the handle shown on screen points to.
 *
 * Read from the handle unless a link was typed in, so the two can never
 * disagree: a merchant who renames the account only has one field to change,
 * and the tag is a link from the moment the section is added rather than the
 * plain text a blank "Profile link" used to leave behind.
 */
function instagramProfileUrl(handle: string, profileUrl: string) {
  if (profileUrl) {
    return profileUrl;
  }
  const account = handle?.trim().replace(/^@+/, "").replace(/\/+$/, "");
  return account ? `https://www.instagram.com/${account}` : "";
}

export default function Instagram(props: InstagramProps) {
  const { t } = useTranslation();
  const {
    ref,
    heading,
    handle,
    profileUrl: configuredProfileUrl,
    showViewMore,
    desktopColumns,
    itemsGap,
    children,
    ...rest
  } = props;
  const profileUrl = instagramProfileUrl(handle, configuredProfileUrl);

  const handleLabel = (
    <>
      <span className="whitespace-nowrap text-base leading-none tracking-[0.28px] underline">
        {handle}
      </span>
      <ArrowRight />
    </>
  );

  const viewMoreClass =
    "flex aspect-square w-full items-center justify-center rounded-[16px] bg-background p-4 text-center";

  const viewMoreLabel = (
    // The design sets this style's line height to 100%, so the two lines
    // sit a full 24px apart rather than the 36px `leading-normal` gives.
    <span className="font-serif text-[24px] text-body-subtle leading-none">
      {t("instagram.viewMoreIn")}
      <br />
      <span className="text-body">{handle}</span>
    </span>
  );

  return (
    <Section ref={ref} {...rest}>
      <div className="flex w-full flex-col gap-16">
        {(heading || handle) && (
          <div className="flex w-full flex-col items-start justify-center gap-4 md:flex-row md:items-center">
            {heading ? (
              <h3 className="whitespace-nowrap font-serif text-[44px] text-body leading-[1.1] tracking-[-1.32px] md:flex-1">
                {heading}
              </h3>
            ) : null}
            {handle ? (
              profileUrl ? (
                <Link
                  className="flex shrink-0 items-center gap-2.5 p-1 text-body"
                  target="_blank"
                  to={profileUrl}
                >
                  {handleLabel}
                </Link>
              ) : (
                <div className="flex shrink-0 items-center gap-2.5 p-1 text-body">
                  {handleLabel}
                </div>
              )
            ) : null}
          </div>
        )}

        <div
          className="grid w-full grid-cols-2 gap-x-5 gap-y-6 md:grid-cols-3 md:gap-(--ig-gap) lg:[grid-template-columns:repeat(var(--ig-cols),minmax(0,1fr))]"
          style={
            {
              "--ig-gap": `${itemsGap}px`,
              "--ig-cols": desktopColumns,
            } as CSSProperties
          }
        >
          {children}

          {showViewMore ? (
            profileUrl ? (
              <Link className={viewMoreClass} target="_blank" to={profileUrl}>
                {viewMoreLabel}
              </Link>
            ) : (
              <div className={viewMoreClass}>{viewMoreLabel}</div>
            )
          ) : null}
        </div>
      </div>
    </Section>
  );
}

export const schema = createSchema({
  type: "instagram",
  title: "Instagram",
  previewImage:
    "https://cdn.shopify.com/s/files/1/0762/8642/7358/files/maison-instagram.v1.webp?v=1798428497",
  childTypes: ["instagram--item"],
  settings: [
    {
      group: "Layout",
      inputs: [
        ...layoutInputs.filter((inp) => inp.name !== "borderRadius"),
        {
          type: "range",
          name: "desktopColumns",
          label: "Columns (desktop)",
          configs: { min: 3, max: 6, step: 1 },
          defaultValue: 5,
        },
        {
          type: "range",
          name: "itemsGap",
          label: "Items gap",
          configs: { min: 8, max: 40, step: 4, unit: "px" },
          defaultValue: 24,
        },
      ],
    },
    {
      group: "Background",
      inputs: backgroundInputs.filter((inp) => inp.name === "backgroundColor"),
    },
    {
      group: "Account",
      inputs: [
        {
          type: "text",
          name: "heading",
          label: "Heading",
          defaultValue: "Instagram",
        },
        {
          type: "text",
          name: "handle",
          label: "Handle",
          defaultValue: "@yourstore",
        },
        {
          type: "url",
          name: "profileUrl",
          label: "Profile link",
          placeholder: "https://www.instagram.com/your-handle",
          helpText: "Leave empty to link to the handle above on instagram.com.",
        },
        {
          type: "switch",
          name: "showViewMore",
          label: "Show 'View more' tile",
          defaultValue: true,
        },
      ],
    },
  ],
  presets: {
    backgroundColor: "#F9F7F4",
    heading: "Instagram",
    handle: "@yourstore",
    profileUrl: "",
    showViewMore: true,
    desktopColumns: 5,
    itemsGap: 24,
    children: [
      { type: "instagram--item" },
      { type: "instagram--item" },
      { type: "instagram--item" },
      { type: "instagram--item" },
    ],
  },
});
