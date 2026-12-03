import { cva } from "class-variance-authority";

/**
 * The gutters and maximum width the announcement bar, the nav and the footer
 * all measure their content against.
 *
 * Each of the three carried its own copy and they had drifted apart. The
 * footer stopped widening its gutter at `lg` where the nav carries on to
 * `xl`, and the announcement bar sat on a gutter of its own at every size —
 * so three rows stacked directly on top of one another started their content
 * on three different columns. One definition keeps them on the same column
 * whatever width the merchant has chosen.
 *
 * `padding` goes on the full-bleed element that paints the row's background,
 * `width` on the content inside it, which is why they are separate variants
 * rather than one class list.
 */
export const layoutWidth = cva("", {
  variants: {
    width: {
      full: "h-full w-full",
      stretch: "h-full w-full",
      fixed: "mx-auto h-full w-full max-w-(--page-width)",
    },
    padding: {
      full: "",
      stretch: "px-3 md:px-10 xl:px-16",
      fixed: "mx-auto px-5 md:px-6 xl:px-10",
    },
  },
});
