import type { WeaverseThemeSchema } from "@weaverse/hydrogen/react-router";
import enUS from "~/locales/en.json";
import type { StoreLocalization } from "~/types/locale";
import {
  DEFAULT_LOCALE,
  SOCIAL_SLOT_COUNT,
  SUPPORTED_LOCALES,
} from "~/utils/const";
import { version } from "../../package.json";

/** The marks an icon slot can be set to, shared by the bar and the footer. */
const SOCIAL_ICON_OPTIONS = [
  { value: "none", label: "None" },
  { value: "instagram", label: "Instagram" },
  { value: "facebook", label: "Facebook" },
  { value: "x", label: "X (formerly Twitter)" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "tiktok", label: "TikTok" },
  { value: "youtube", label: "YouTube" },
  { value: "pinterest", label: "Pinterest" },
  { value: "threads", label: "Threads" },
];

/**
 * A condition for a slot, in the two forms it has to exist in.
 *
 * Weaverse hands theme-setting conditions to Studio as source text —
 * `input.condition.toString()` — so a plain closure is no use there: the slot
 * number and the prefix it captured are not in scope when Studio evaluates
 * that text, and the input ends up always visible. Compiling the body with
 * `new Function` would inline them, but Oxygen runs on workerd, which refuses
 * to build code from strings at all.
 *
 * So the closure runs here and a literal source string goes to Studio, with
 * `toString` overridden to hand it over. The two spellings of the same test
 * sit side by side on purpose: they have to be changed together.
 */
function slotCondition(countKey: string, index: number, iconKey?: string) {
  const withinCount = `Number(theme["${countKey}"] ?? 0) >= ${index}`;
  const source = iconKey
    ? `(theme) => ${withinCount} && theme["${iconKey}"] !== "none"`
    : `(theme) => ${withinCount}`;

  const condition = (theme: Record<string, unknown>) =>
    Number(theme[countKey] ?? 0) >= index &&
    (!iconKey || theme[iconKey] !== "none");
  condition.toString = () => source;

  return condition;
}

/** A believable address for each mark, shown greyed in its slot's Link field. */
const SOCIAL_LINK_PLACEHOLDERS: Record<string, string> = {
  instagram: "https://www.instagram.com/your-handle",
  facebook: "https://www.facebook.com/your-page",
  x: "https://x.com/your-handle",
  linkedin: "https://www.linkedin.com/company/your-company",
  tiktok: "https://www.tiktok.com/@your-handle",
  youtube: "https://www.youtube.com/@your-channel",
  pinterest: "https://www.pinterest.com/your-handle",
  threads: "https://www.threads.net/@your-handle",
};

/**
 * One icon slot: what it shows and where it goes.
 *
 * `prefix` is what keeps the two rows apart — the bar and the footer each own
 * their slots, so changing one never moves the other.
 *
 * Theme settings have no repeater input, so a row is a fixed run of slots.
 * Showing all of them at once made for a long scroll of fields nobody was
 * using, so a count governs how many are on screen — the same "… to show"
 * range the sections use for their own items.
 */
function socialSlot(prefix: string, index: number, defaultIcon: string) {
  const countKey = `${prefix}sToShow`;
  const iconKey = `${prefix}${index}Icon`;

  return [
    {
      type: "select" as const,
      name: iconKey,
      label: `Icon ${index}`,
      configs: { options: SOCIAL_ICON_OPTIONS },
      defaultValue: defaultIcon,
      condition: slotCondition(countKey, index),
    },
    {
      type: "text" as const,
      name: `${prefix}${index}Link`,
      label: `Link ${index}`,
      // Keyed to the mark this slot ships with rather than one example for
      // all of them: a Facebook slot suggesting an Instagram URL reads as a
      // mistake in the theme.
      placeholder: SOCIAL_LINK_PLACEHOLDERS[defaultIcon] ?? "https://",
      condition: slotCondition(countKey, index, iconKey),
    },
  ];
}

/** The count, then every slot it can reveal. */
function socialSlots(prefix: string, defaults: string[]) {
  return [
    {
      type: "range" as const,
      name: `${prefix}sToShow`,
      label: "Icons to show",
      defaultValue: defaults.length,
      configs: { min: 0, max: SOCIAL_SLOT_COUNT, step: 1 },
    },
    ...Array.from({ length: SOCIAL_SLOT_COUNT }, (_, i) =>
      socialSlot(prefix, i + 1, defaults[i] ?? "none"),
    ).flat(),
  ];
}

export const themeSchema: WeaverseThemeSchema = {
  info: {
    version,
    author: "Weaverse",
    name: "Maison",
    authorProfilePhoto:
      "https://cdn.shopify.com/s/files/1/0838/0052/3057/files/Weaverse_logo_-_3000x_e2fa8c13-dac2-4dcb-a2c2-f7aaf7a58169.png?v=1698245759",
    documentationUrl: "https://weaverse.io/docs",
    supportUrl: "https://help.weaverse.io/",
  },
  i18n: {
    urlStructure: "url-path",
    defaultLocale: DEFAULT_LOCALE,
    shopLocales: [...SUPPORTED_LOCALES],
    // The theme ships one catalogue, for the default locale. Every other
    // locale is translated by the merchant in Studio, and `translation` is
    // what puts that UI in front of them.
    staticContent: enUS,
    translation: true,
  },
  settings: [
    {
      group: "Layout",
      inputs: [
        {
          type: "range",
          label: "Page width",
          name: "pageWidth",
          configs: {
            min: 1000,
            max: 1600,
            step: 10,
            unit: "px",
          },
          defaultValue: 1440,
        },
        {
          type: "range",
          label: "Nav height (mobile)",
          name: "navHeightMobile",
          configs: {
            min: 2,
            max: 8,
            step: 1,
            unit: "rem",
          },
          defaultValue: 3,
        },
        {
          type: "range",
          label: "Nav height (tablet)",
          name: "navHeightTablet",
          configs: {
            min: 2,
            max: 8,
            step: 1,
            unit: "rem",
          },
          defaultValue: 4,
        },
        {
          type: "range",
          label: "Nav height (desktop)",
          name: "navHeightDesktop",
          configs: {
            min: 2,
            max: 8,
            step: 1,
            unit: "rem",
          },
          defaultValue: 5,
        },
      ],
    },
    {
      group: "Scrolling announcements",
      inputs: [
        {
          type: "richtext",
          name: "topbarText",
          label: "Content",
          defaultValue: "",
        },
        {
          type: "range",
          label: "Content gap",
          name: "topbarScrollingGap",
          configs: {
            min: 0,
            max: 100,
            step: 1,
            unit: "px",
          },
          defaultValue: 44,
        },
        {
          type: "range",
          label: "Height",
          name: "topbarHeight",
          configs: {
            min: 10,
            max: 100,
            step: 1,
            unit: "px",
          },
          // 48 = 32px social buttons + 8px vertical padding on each side, which
          // is also the height the tablet/mobile bar uses in the design.
          defaultValue: 48,
        },
        {
          type: "range",
          label: "Scrolling speed",
          name: "topbarScrollingSpeed",
          configs: {
            min: 1,
            max: 20,
            step: 1,
            unit: "x",
          },
          defaultValue: 1,
        },
        {
          // The bar carries its own row of icons, separate from the footer's:
          // each slot picks what it shows and where it goes. A slot with no
          // link is left off the bar.
          type: "heading",
          label: "Social links",
        },
        ...socialSlots("topbarSocial", ["instagram", "facebook", "x"]),
      ],
    },
    {
      group: "Header",
      inputs: [
        {
          type: "select",
          name: "headerWidth",
          label: "Header width",
          configs: {
            options: [
              { value: "full", label: "Full page" },
              { value: "stretch", label: "Stretch" },
              { value: "fixed", label: "Fixed" },
            ],
          },
          defaultValue: "fixed",
        },
        {
          type: "switch",
          label: "Enable transparent header",
          name: "enableTransparentHeader",
          defaultValue: false,
          helpText: "Header is transparent in home page only.",
        },
        {
          type: "image",
          name: "logoData",
          label: "Logo",
          // No default: the header falls back to the shop-name wordmark, which
          // is what the design specifies. Merchants can still upload an image.
        },
        {
          type: "image",
          name: "transparentLogoData",
          label: "Logo on transparent header",
          // No default: a transparent header sits on top of the hero image, so
          // the shop-name wordmark is the correct starting point here too.
          condition: (theme) => theme.enableTransparentHeader === true,
        },
        {
          type: "range",
          name: "logoWidth",
          label: "Logo width",
          configs: {
            min: 50,
            max: 500,
            step: 1,
            unit: "px",
          },
          defaultValue: 150,
        },
        {
          type: "heading",
          label: "Menu",
        },
        {
          type: "select",
          name: "openMenuBy",
          label: "Open menu by",
          configs: {
            options: [
              { value: "hover", label: "Mouse hover" },
              { value: "click", label: "Mouse click" },
            ],
          },
          defaultValue: "click",
        },
      ],
    },
    {
      group: "Colors",
      inputs: [
        {
          type: "heading",
          label: "General",
        },
        {
          type: "color",
          label: "Background",
          name: "colorBackground",
          defaultValue: "#ffffff",
        },
        {
          type: "color",
          label: "Text",
          name: "colorText",
          defaultValue: "#24211E",
        },
        {
          type: "color",
          label: "Text (subtle)",
          name: "colorTextSubtle",
          // Design system's Color/text/subtle
          defaultValue: "#7B7165",
        },
        {
          type: "color",
          label: "Text (inverse)",
          name: "colorTextInverse",
          defaultValue: "#fff",
        },
        {
          type: "color",
          // The design system's Background/subtle-(ui): the quiet surface a
          // message row or a panel sits on inside a white card, where the
          // page background would leave it invisible and a border colour
          // would be too dark.
          label: "Background (subtle)",
          name: "colorBackgroundSubtle",
          defaultValue: "#F2F0EE",
        },
        {
          type: "color",
          label: "Borders",
          name: "colorLine",
          defaultValue: "#A79D95",
        },
        {
          type: "color",
          label: "Borders (subtle)",
          name: "colorLineSubtle",
          defaultValue: "#DBD7D1",
        },
        {
          type: "heading",
          label: "Announcement bar",
        },
        {
          type: "color",
          label: "Announcement text",
          name: "topbarTextColor",
          defaultValue: "#F1EAE5",
        },
        {
          type: "color",
          label: "Announcement background",
          name: "topbarBgColor",
          defaultValue: "#615E58",
        },
        {
          type: "heading",
          label: "Header",
        },
        {
          type: "color",
          label: "Header background",
          name: "headerBgColor",
          defaultValue: "#ebeae5",
        },
        {
          type: "color",
          label: "Header text",
          name: "headerText",
          defaultValue: "#3C3428",
        },
        {
          type: "color",
          label: "Transparent header text",
          name: "transparentHeaderText",
          defaultValue: "#ffffff",
        },
        {
          type: "heading",
          label: "Footer",
        },
        {
          type: "color",
          label: "Footer background",
          name: "footerBgColor",
          defaultValue: "#38352F",
        },
        {
          type: "color",
          label: "Footer text",
          name: "footerText",
          defaultValue: "#F1F1E6",
        },
        {
          type: "heading",
          label: "Button (primary)",
        },
        {
          type: "color",
          label: "Background color",
          name: "buttonPrimaryBg",
          // Figma's `--color/primary/background`, used by the rich text CTA,
          // the B2B location dialog and the single product button.
          defaultValue: "#8A7F68",
        },
        {
          type: "color",
          label: "Text color",
          name: "buttonPrimaryColor",
          defaultValue: "#F1EEEA",
        },
        {
          type: "heading",
          label: "Button (secondary)",
        },
        {
          type: "color",
          label: "Background color",
          name: "buttonSecondaryBg",
          defaultValue: "#F0EFED",
        },
        {
          type: "color",
          label: "Text color",
          name: "buttonSecondaryColor",
          defaultValue: "#24211E",
        },
        {
          type: "heading",
          label: "Button (outline)",
        },
        {
          type: "color",
          label: "Text and border",
          name: "buttonOutlineTextAndBorder",
          defaultValue: "#524B46",
        },
        {
          type: "heading",
          label: "Badges / labels / tags",
        },
        {
          type: "color",
          label: "Discounts",
          name: "saleBadgeColor",
          defaultValue: "#c6512c",
        },
        {
          type: "color",
          label: "New",
          name: "newBadgeColor",
          defaultValue: "#67785d",
        },
        {
          type: "color",
          label: "Best seller / Hot",
          name: "bestSellerBadgeColor",
          defaultValue: "#000000",
        },
        {
          type: "color",
          label: "Bundle",
          name: "bundleBadgeColor",
          defaultValue: "#10804c",
        },
        {
          type: "color",
          label: "Collection",
          name: "collectionBadgeColor",
          defaultValue: "#F2EDE1",
        },
        {
          type: "color",
          label: "Sold out / unavailable",
          name: "soldOutBadgeColor",
          defaultValue: "#d4d4d4",
        },
        {
          type: "heading",
          label: "Others",
        },
        {
          type: "color",
          label: "Compare price text",
          name: "comparePriceTextColor",
          defaultValue: "#84807B",
        },
        {
          type: "color",
          label: "Product reviews",
          name: "productReviewsColor",
          defaultValue: "#108474",
        },
      ],
    },
    {
      group: "Typography",
      inputs: [
        {
          type: "heading",
          label: "Headings",
        },
        {
          type: "select",
          label: "Letter spacing",
          name: "headingBaseSpacing",
          configs: {
            options: [
              { label: "-75", value: "-0.075em" },
              { label: "-50", value: "-0.05em" },
              { label: "-25", value: "-0.025em" },
              { label: "-12.5", value: "-0.0125em" },
              { label: "0", value: "0em" },
              { label: "25", value: "0.025em" },
              { label: "50", value: "0.05em" },
              { label: "75", value: "0.075em" },
              { label: "100", value: "0.1em" },
              { label: "150", value: "0.15em" },
              { label: "200", value: "0.2em" },
              { label: "250", value: "0.25em" },
            ],
          },
          defaultValue: "-0.025em",
        },
        {
          type: "range",
          label: "Font size",
          name: "h1BaseSize",
          configs: {
            min: 48,
            max: 92,
            step: 1,
            unit: "px",
          },
          // 63 makes the 1.2 scale land on the design system's h3/h4/h6
          // (44 / 37 / 26).
          defaultValue: 63,
        },
        {
          type: "range",
          label: "Line height",
          name: "headingBaseLineHeight",
          configs: {
            min: 0.8,
            max: 2,
            step: 0.1,
          },
          defaultValue: 1.1,
        },
        {
          type: "heading",
          label: "Body text",
        },
        {
          type: "select",
          label: "Letter spacing",
          name: "bodyBaseSpacing",
          configs: {
            options: [
              { label: "-75", value: "-0.075em" },
              { label: "-50", value: "-0.05em" },
              { label: "-25", value: "-0.025em" },
              { label: "-12.5", value: "-0.0125em" },
              { label: "0", value: "0em" },
              { label: "25", value: "0.025em" },
              { label: "50", value: "0.05em" },
              { label: "75", value: "0.075em" },
              { label: "100", value: "0.1em" },
              { label: "150", value: "0.15em" },
              { label: "200", value: "0.2em" },
              { label: "250", value: "0.25em" },
            ],
          },
          defaultValue: "0.025em",
        },
        {
          type: "range",
          label: "Font size",
          name: "bodyBaseSize",
          configs: {
            min: 12,
            max: 48,
            step: 1,
            unit: "px",
          },
          defaultValue: 14,
        },
        {
          type: "range",
          label: "Line height",
          name: "bodyBaseLineHeight",
          configs: {
            min: 0.8,
            max: 2,
            step: 0.1,
          },
          defaultValue: 1.6,
        },
      ],
    },
    {
      group: "Buttons",
      inputs: [
        {
          type: "range",
          label: "Corner radius",
          name: "btnCornerRadius",
          configs: {
            min: 0,
            max: 100,
            step: 1,
            unit: "px",
          },
          // Design system's Border/radius-sm
          defaultValue: 12,
        },
      ],
    },
    {
      group: "Product badges",
      inputs: [
        {
          type: "range",
          label: "Border radius",
          name: "badgeBorderRadius",
          configs: {
            min: 0,
            max: 20,
            step: 2,
            unit: "px",
          },
          // Design system's Border/radius-sm
          defaultValue: 12,
        },
        {
          type: "select",
          label: "Text transform",
          name: "badgeTextTransform",
          configs: {
            options: [
              { value: "none", label: "None" },
              { value: "uppercase", label: "Uppercase" },
              { value: "lowercase", label: "Lowercase" },
              { value: "capitalize", label: "Capitalize" },
            ],
          },
          defaultValue: "Uppercase",
        },
        {
          type: "text",
          label: "Best Seller / Hot text",
          name: "bestSellerBadgeText",
          defaultValue: "Best Seller",
          placeholder: "Best Seller",
        },
        {
          type: "text",
          label: "New text",
          name: "newBadgeText",
          defaultValue: "New",
          placeholder: "New",
        },
        {
          type: "range",
          label: "Days old",
          name: "newBadgeDaysOld",
          configs: {
            min: 0,
            max: 365,
            step: 1,
          },
          defaultValue: 30,
          helpText:
            "The <strong>New</strong> badge will be shown if the product is published within the last days.",
        },
        {
          type: "text",
          label: "Bundle text",
          name: "bundleBadgeText",
          defaultValue: "Bundle",
          placeholder: "Bundle",
        },
        {
          type: "text",
          label: "Sold out text",
          name: "soldOutBadgeText",
          defaultValue: "Sold out",
          placeholder: "Sold out",
        },
        {
          type: "textarea",
          label: "Sale badge text",
          name: "saleBadgeText",
          defaultValue: "[percentage]% Off",
          placeholder: "[percentage]% Off, Saved [amount], or Sale",
          helpText: [
            "<p class='mb-1'>- Use <strong>[percentage]</strong> to display the discount percentage.</p>",
            "<p class='mb-1'>- Use <strong>[amount]</strong> to display the discount amount.</p>",
            "<p>E.g. <strong>[percentage]% Off</strong>, <strong>Saved [amount]</strong>, or <strong>Sale</strong>.</p>",
          ].join(""),
        },
      ],
    },
    {
      group: "Product cards",
      inputs: [
        {
          type: "color",
          name: "pcardBackgroundColor",
          label: "Background color",
          defaultValue: "",
        },
        {
          type: "range",
          name: "pcardBorderRadius",
          label: "Border radius",
          configs: {
            min: 0,
            max: 40,
            step: 2,
            unit: "px",
          },
          defaultValue: 0,
        },
        {
          type: "heading",
          label: "Image",
        },
        {
          type: "switch",
          name: "pcardShowImageOnHover",
          label: "Show second image on hover",
          defaultValue: true,
        },
        {
          type: "select",
          name: "pcardImageRatio",
          label: "Image aspect ratio",
          defaultValue: "adapt",
          configs: {
            options: [
              { value: "adapt", label: "Adapt to image" },
              { value: "1/1", label: "Square (1/1)" },
              { value: "3/4", label: "Portrait (3/4)" },
              { value: "4/3", label: "Landscape (4/3)" },
              { value: "16/9", label: "Widescreen (16/9)" },
            ],
          },
          helpText:
            'Learn more about image <a href="https://developer.mozilla.org/en-US/docs/Web/CSS/aspect-ratio" target="_blank" rel="noopener noreferrer">aspect ratio</a> property.',
        },
        {
          type: "heading",
          label: "Content",
        },
        {
          type: "select",
          label: "Title & prices alignment",
          name: "pcardTitlePricesAlignment",
          configs: {
            options: [
              { value: "horizontal", label: "Horizontal" },
              { value: "vertical", label: "Vertical" },
            ],
          },
          defaultValue: "horizontal",
        },
        {
          type: "toggle-group",
          name: "pcardAlignment",
          label: "Content alignment",
          configs: {
            options: [
              { value: "left", label: "Left", icon: "align-start-vertical" },
              {
                value: "center",
                label: "Center",
                icon: "align-center-vertical",
              },
              { value: "right", label: "Right", icon: "align-end-vertical" },
            ],
          },
          defaultValue: "center",
          condition: (theme) => theme.pcardTitlePricesAlignment === "vertical",
        },
        {
          type: "switch",
          label: "Show vendor",
          name: "pcardShowVendor",
          defaultValue: true,
        },
        {
          type: "switch",
          label: "Show reviews (stars rating)",
          name: "pcardShowReviews",
          defaultValue: true,
        },
        {
          type: "switch",
          label: "Show lowest price",
          name: "pcardShowLowestPrice",
          defaultValue: false,
        },
        {
          type: "switch",
          label: "Show sale price",
          name: "pcardShowSalePrice",
          defaultValue: true,
          condition: (theme) => theme.pcardShowLowestPrice !== true,
        },
        {
          type: "switch",
          label: "Show option values",
          name: "pcardShowOptionValues",
          defaultValue: true,
        },
        {
          type: "text",
          label: "Option to show",
          name: "pcardOptionToShow",
          defaultValue: "Color",
          placeholder: "Color",
          condition: (theme) => theme.pcardShowOptionValues === true,
        },
        {
          type: "range",
          label: "Max option values to show",
          name: "pcardMaxOptionValues",
          configs: {
            min: 2,
            max: 10,
          },
          defaultValue: 5,
          condition: (theme) => theme.pcardShowOptionValues === true,
        },
        {
          type: "heading",
          label: "Quick shop",
        },
        {
          type: "switch",
          label: "Enable quick shop",
          name: "pcardEnableQuickShop",
          defaultValue: true,
        },
        {
          type: "switch",
          label: "Show when hovering product card",
          name: "pcardShowQuickShopOnHover",
          defaultValue: true,
          condition: (theme) => theme.pcardEnableQuickShop === true,
        },
        {
          type: "select",
          label: "Quick shop button placement",
          name: "pcardQuickShopButtonPlacement",
          configs: {
            options: [
              { value: "image", label: "On product image" },
              { value: "bottom", label: "At card bottom" },
            ],
          },
          defaultValue: "image",
          condition: (theme) => theme.pcardEnableQuickShop === true,
        },
        {
          type: "select",
          label: "Quick shop button type",
          name: "pcardQuickShopButtonType",
          configs: {
            options: [
              { value: "icon", label: "Icon button" },
              { value: "text", label: "Text button" },
            ],
          },
          defaultValue: "icon",
          condition: (theme) => theme.pcardEnableQuickShop === true,
        },
        {
          type: "translation-key",
          label: "Quick shop button text",
          name: "product.selectOptions",
          placeholder: "Select options",
          condition: (theme) => {
            return (
              theme.pcardEnableQuickShop === true &&
              theme.pcardQuickShopButtonType === "text"
            );
          },
        },
        {
          type: "select",
          label: "Quick shop panel type",
          name: "pcardQuickShopPanelType",
          configs: {
            options: [
              { value: "modal", label: "Modal" },
              { value: "drawer", label: "Drawer" },
            ],
          },
          defaultValue: "modal",
          condition: (theme) => theme.pcardEnableQuickShop === true,
        },
        {
          type: "heading",
          label: "Badges",
        },
        {
          type: "switch",
          label: "Show sale badge",
          name: "pcardShowSaleBadge",
          defaultValue: true,
        },
        {
          type: "switch",
          label: "Show bundle badge",
          name: "pcardShowBundleBadge",
          defaultValue: true,
        },
        {
          type: "switch",
          label: "Show Hot / Best Seller badge",
          name: "pcardShowBestSellerBadge",
          defaultValue: true,
        },
        {
          type: "switch",
          label: "Show New badge",
          name: "pcardShowNewBadge",
          defaultValue: true,
        },
        {
          type: "switch",
          label: "Show Out of stock badge",
          name: "pcardShowOutOfStockBadge",
          defaultValue: false,
        },
      ],
    },
    {
      group: "Animations and effects",
      inputs: [
        {
          type: "switch",
          label: "Enable view transition",
          name: "enableViewTransition",
          defaultValue: true,
          helpText:
            'Learn more about how <a href="https://developer.mozilla.org/en-US/docs/Web/API/View_Transitions_API" target="_blank" rel="noreferrer">View Transitions API</a> work.',
        },
        {
          type: "switch",
          label: "Reveal elements on scroll",
          name: "revealElementsOnScroll",
          defaultValue: true,
        },
      ],
    },
    {
      group: "Newsletter Popup",
      inputs: [
        {
          type: "switch",
          label: "Enable newsletter popup",
          name: "newsletterPopupEnabled",
          defaultValue: true,
        },
        {
          type: "range",
          label: "Delay until popup appears",
          name: "newsletterPopupDelay",
          configs: {
            min: 0,
            max: 20,
            step: 1,
            unit: "s",
          },
          defaultValue: 5,
          condition: (theme) => theme.newsletterPopupEnabled === true,
        },
        {
          type: "switch",
          label: "Show only on home page",
          name: "newsletterPopupHomeOnly",
          defaultValue: true,
          condition: (theme) => theme.newsletterPopupEnabled === true,
        },
        {
          type: "switch",
          label: "Allow dismiss",
          name: "newsletterPopupAllowDismiss",
          defaultValue: false,
          condition: (theme) => theme.newsletterPopupEnabled === true,
        },
        {
          type: "image",
          label: "Image",
          name: "newsletterPopupImage",
          defaultValue: "",
          condition: (theme) => theme.newsletterPopupEnabled === true,
        },
        {
          type: "select",
          label: "Image position",
          name: "newsletterPopupImagePosition",
          configs: {
            options: [
              { value: "top", label: "Top" },
              { value: "left", label: "Left" },
              { value: "right", label: "Right" },
            ],
          },
          defaultValue: "left",
          helpText: "Image position for desktop devices only",
          condition: (theme) =>
            theme.newsletterPopupEnabled === true && theme.newsletterPopupImage,
        },
        {
          type: "translation-key",
          label: "Heading",
          name: "newsletter.popup.heading",
          placeholder: "Stay in the loop!",
          condition: (theme) => theme.newsletterPopupEnabled === true,
        },
        {
          type: "translation-key",
          label: "Description",
          name: "newsletter.popup.description",
          placeholder: "Subscribe to our newsletter...",
          condition: (theme) => theme.newsletterPopupEnabled === true,
        },
        {
          type: "translation-key",
          label: "Button text",
          name: "newsletter.popup.buttonText",
          placeholder: "Get 15% Off Your First Order",
          condition: (theme) => theme.newsletterPopupEnabled === true,
        },
        {
          type: "select",
          label: "Popup position",
          name: "newsletterPopupPosition",
          configs: {
            options: [
              { value: "center", label: "Center" },
              { value: "top-left", label: "Top Left" },
              { value: "top-right", label: "Top Right" },
              { value: "bottom-left", label: "Bottom Left" },
              { value: "bottom-right", label: "Bottom Right" },
            ],
          },
          defaultValue: "center",
          condition: (theme) => theme.newsletterPopupEnabled === true,
        },
      ],
    },
    {
      group: "Search",
      inputs: [
        {
          type: "textarea",
          name: "popularSearchKeywords",
          label: "Popular search keywords",
          defaultValue: "",
          placeholder: "Covers, Sheets, Pillowcases, Blankets, Shams",
          helpText:
            "Enter popular search keywords separated by commas. E.g. <strong>Covers, Sheets, Pillowcases, Blankets, Shams</strong>",
        },
      ],
    },
    {
      group: "Cart",
      inputs: [
        {
          type: "switch",
          label: "Enable free shipping progress bar",
          name: "enableFreeShippingProgressBar",
          defaultValue: true,
        },
        {
          type: "range",
          label: "Free shipping threshold",
          name: "freeShippingThreshold",
          configs: {
            min: 0,
            max: 500,
            step: 5,
            unit: "$",
          },
          defaultValue: 100,
          condition: (theme) => theme.enableFreeShippingProgressBar === true,
        },
        {
          type: "translation-key",
          label: "Progress message",
          name: "cart.freeShippingProgress",
          placeholder: "You're {{amount}} away from free shipping!",
          helpText: "Use {{amount}} as placeholder for remaining amount",
          condition: (theme) => theme.enableFreeShippingProgressBar === true,
        },
        {
          type: "translation-key",
          label: "Success message",
          name: "cart.freeShippingReached",
          placeholder: "Congratulations! You've got free shipping!",
          condition: (theme) => theme.enableFreeShippingProgressBar === true,
        },
        {
          type: "switch",
          label: "Enable cart note",
          name: "enableCartNote",
          defaultValue: true,
        },
        {
          type: "text",
          label: "Cart note button text",
          name: "cartNoteButtonText",
          defaultValue: "Add a note",
          placeholder: "Add a note",
          condition: (theme) => theme.enableCartNote === true,
        },
        {
          type: "switch",
          label: "Enable discount code",
          name: "enableDiscountCode",
          defaultValue: true,
        },
        {
          type: "text",
          label: "Discount code button text",
          name: "discountCodeButtonText",
          defaultValue: "Discount code",
          placeholder: "Discount code",
          condition: (theme) => theme.enableDiscountCode === true,
        },
        {
          type: "switch",
          label: "Enable gift card",
          name: "enableGiftCard",
          defaultValue: true,
        },
        {
          type: "text",
          label: "Gift card button text",
          name: "giftCardButtonText",
          defaultValue: "Giftcard",
          placeholder: "Giftcard",
          condition: (theme) => theme.enableGiftCard === true,
        },
      ],
    },
    {
      group: "Footer",
      inputs: [
        {
          type: "select",
          name: "footerWidth",
          label: "Footer width",
          configs: {
            options: [
              { value: "full", label: "Full page" },
              { value: "stretch", label: "Stretch" },
              { value: "fixed", label: "Fixed" },
            ],
          },
          defaultValue: "fixed",
        },
        {
          type: "switch",
          name: "showFooterWordmark",
          label: "Show oversized wordmark",
          defaultValue: true,
        },
        {
          type: "text",
          name: "footerWordmark",
          label: "Wordmark text",
          defaultValue: "",
          placeholder: "Defaults to the store name",
          helpText:
            "Set at 128px with wide letter spacing on desktop — keep it under about 8 characters so it does not overflow.",
          condition: (theme) => theme.showFooterWordmark === true,
        },
        {
          type: "range",
          name: "footerWordmarkScale",
          label: "Wordmark size",
          configs: { min: 50, max: 150, step: 5, unit: "%" },
          defaultValue: 100,
          helpText:
            "100% spans the full footer width. Lower values shrink it, higher values let it bleed past the edges.",
          condition: (theme) => theme.showFooterWordmark === true,
        },
        {
          type: "translation-key",
          name: "footer.brandHeading",
          label: "Brand heading",
          placeholder: "Our shop",
        },
        {
          type: "translation-key",
          name: "footer.bio",
          label: "Store bio",
          placeholder:
            "We are a team of designers, developers, and creatives...",
        },
        {
          // The footer's own row, four marks shown of the six it can hold.
          // Shaped like the bar's so the two read the same in Studio, but
          // kept apart: these are the shop's accounts, the bar's are
          // whatever it wants to point at.
          type: "heading",
          label: "Social links",
        },
        ...socialSlots("footerSocial", [
          "facebook",
          "x",
          "instagram",
          "linkedin",
        ]),
        {
          type: "heading",
          label: "Newsletter",
        },
        {
          type: "switch",
          name: "showNewsletterSignup",
          label: "Show newsletter signup",
          defaultValue: true,
        },
        {
          type: "translation-key",
          name: "footer.newsletterTitle",
          label: "Title",
          placeholder: "Stay in touch",
        },
        {
          type: "translation-key",
          name: "footer.newsletterDescription",
          label: "Description",
          placeholder: "News and inspiration in your inbox, every week.",
        },
        {
          type: "translation-key",
          name: "footer.newsletterPlaceholder",
          label: "Input placeholder",
          placeholder: "Please enter your email",
        },
        {
          type: "translation-key",
          name: "footer.newsletterButton",
          label: "Button text",
          placeholder: "Send",
        },
        {
          type: "richtext",
          name: "copyright",
          label: "Copyright text",
          placeholder: "© 2024 Your store. All rights reserved.",
        },
        {
          type: "heading",
          label: "Payment icons",
        },
        {
          type: "switch",
          name: "showVisaIcon",
          label: "Show Visa",
          defaultValue: true,
        },
        {
          type: "switch",
          name: "showMastercardIcon",
          label: "Show Mastercard",
          defaultValue: true,
        },
        {
          type: "switch",
          name: "showAmexIcon",
          label: "Show American Express",
          defaultValue: true,
        },
        {
          type: "switch",
          name: "showPaypalIcon",
          label: "Show PayPal",
          defaultValue: false,
        },
        {
          type: "switch",
          name: "showDinersClubIcon",
          label: "Show Diners Club",
          defaultValue: false,
        },
      ],
    },
  ],
};

/**
 * Narrow the declared locales to those Shopify actually has live, so the
 * Studio locale picker and the storefront selector agree.
 */
export function getThemeSchema({
  availableLocales,
  defaultLocale,
}: StoreLocalization): WeaverseThemeSchema {
  return {
    ...themeSchema,
    i18n: {
      ...(themeSchema.i18n ?? {
        urlStructure: "url-path" as const,
        defaultLocale,
        shopLocales: availableLocales,
      }),
      defaultLocale,
      shopLocales: availableLocales,
    },
  };
}
