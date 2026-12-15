import { CheckCircleIcon, InfoIcon, XCircleIcon } from "@phosphor-icons/react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "~/utils/cn";

/**
 * The row a form uses to say what happened.
 *
 * Figma 5964-8609 draws these as one quiet surface rather than a green one
 * and a red one. The state is carried by the mark alone, which is the part a
 * shopper reads anyway — and it keeps the row from shouting over the panel it
 * sits in, where it is usually the only colour on screen. The palette green
 * and red it used before were raw Tailwind, so they ignored the merchant's
 * colours entirely and clashed with every theme that was not grey.
 *
 * Losing the colour means the mark is now the only thing separating success
 * from failure, so it is not optional on any variant.
 */
const variants = cva(
  [
    "flex w-full items-center justify-center gap-2",
    "rounded-xl bg-background-subtle px-6 py-[18px]",
    // The design's "title base" token: 14px, line height 1, letter spacing 2%.
    // `text-base` is the theme's own body size, which the review store sets to
    // the 14px the design is drawn at; `text-sm` would quietly shrink that to
    // 12.25px, since it is 0.875 of the same setting rather than a fixed step.
    // Every other place this token appears pairs it with `text-base` too.
    // The size class comes first: in Tailwind v4 it carries a line height of
    // its own, and tailwind-merge would drop a `leading-none` set before it.
    "text-base leading-none tracking-[0.28px]",
    "text-body",
  ],
  {
    variants: {
      variant: {
        info: "",
        error: "",
        success: "",
      },
    },
    defaultVariants: {
      variant: "info",
    },
  },
);

const ICONS = {
  info: InfoIcon,
  error: XCircleIcon,
  success: CheckCircleIcon,
} as const;

export function Banner({
  as: Component = "div",
  children,
  variant,
  className,
  ...rest
}: {
  as?: React.ElementType;
  children: React.ReactNode;
} & VariantProps<typeof variants> &
  React.HTMLAttributes<HTMLElement>) {
  const Icon = ICONS[variant ?? "info"];

  return (
    <Component className={cn(variants({ variant }), className)} {...rest}>
      {/* 16px, the size the design draws, and `shrink-0` so a message that
          wraps to two lines does not squash it into an ellipse. */}
      <Icon aria-hidden className="size-4 shrink-0" />
      {children}
    </Component>
  );
}
