import { XIcon } from "@phosphor-icons/react";
import * as Dialog from "@radix-ui/react-dialog";
import { useTranslation } from "@weaverse/hydrogen/react-router";
import { useState } from "react";
import { Banner } from "~/components/banner";
import { Button } from "~/components/button";
import {
  type CartData,
  postCartEndpoint,
  useCart,
  useCartActions,
  useCartForm,
} from "~/components/cart/cart-store";
import { CART_GIFT_CARDS_PATH } from "~/utils/cart";
import { cn } from "~/utils/cn";

export function NoteDialog({
  cartNote: currentNote,
  layout = "drawer",
}: {
  cartNote: string | null | undefined;
  layout?: "page" | "drawer";
}) {
  const { t } = useTranslation();
  const { formProps, register } = useCartForm();
  const pending = useCart((state) => state.pending.note);
  const failed = useCart((state) => state.errors.note.userErrors.length > 0);
  // A local draft, so the store's answer never overwrites typing in progress.
  const [note, setNote] = useState(currentNote ?? "");
  const [submitted, setSubmitted] = useState(false);
  // Once the save settles, exactly one of the two rows shows. `failed` was
  // already read here to keep the success row off a failed save; Figma
  // 7796-11527 draws the row that was missing on the other side of it, so a
  // shopper whose note did not save is now told so instead of seeing nothing.
  const answered = submitted && !pending;
  const saved = answered && !failed;

  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-gray-900/50 data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out" />
      <Dialog.Content
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          setNote(currentNote ?? "");
          setSubmitted(false);
        }}
        className={cn(
          "fixed z-50 overflow-hidden",
          // 12px, where the discount and gift-card panels beside it keep 16px.
          // The 25 Nov review set popups at 16px and the 6 Dec one asked for 12px
          // on this panel by name; the narrower reading was taken deliberately
          // rather than restyling panels nobody had looked at. Review the three
          // together before matching them up.
          "rounded-xl bg-white p-6 shadow-xl",
          "data-[state=open]:animate-slide-up data-[state=closed]:animate-slide-down",
          layout === "drawer"
            ? "w-[calc(100%-24px)] max-w-[461px] bottom-0 right-0 [--slide-up-from:100%] [--slide-down-duration:300ms] [--slide-down-to:100%]"
            : "w-[calc(100%-48px)] max-w-[400px] md:max-w-[461px] top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 [--slide-up-from:40px] [--slide-down-to:40px]",
        )}
        aria-describedby={undefined}
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <Dialog.Title asChild className="text-base">
            <div className="font-medium">{t("cart.orderNote")}</div>
          </Dialog.Title>
          <Dialog.Close asChild>
            <button
              type="button"
              className="-m-2 shrink-0 p-2"
              aria-label={t("cart.closeDialog")}
            >
              <XIcon size={16} />
            </button>
          </Dialog.Close>
        </div>

        <form
          className="space-y-4"
          {...formProps({ afterSubmit: () => setSubmitted(true) })}
        >
          <textarea
            className="min-h-[92px] w-full resize-none p-3 border border-line-subtle rounded-lg"
            placeholder={t("cart.noteInstructions")}
            rows={3}
            {...register("note", { value: note })}
            onChange={(e) => {
              setNote(e.target.value);
              setSubmitted(false);
            }}
          />
          {saved && <Banner variant="success">{t("cart.noteSaved")}</Banner>}
          {answered && failed && (
            <Banner variant="error">{t("cart.noteFailed")}</Banner>
          )}
          <Button
            // The register gives no `type`, assuming a plain <button>, which
            // submits; the theme's Button defaults to `type="button"`.
            type="submit"
            {...register("note-update")}
            loading={pending}
            disabled={pending}
            className="w-full border-0 py-[18px] leading-tight! [--spinner-duration:400ms]"
          >
            {t("cart.addNote")}
          </Button>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  );
}

export function DiscountDialog({
  discountCodes = [],
  layout = "drawer",
}: {
  discountCodes: CartData["discountCodes"];
  layout?: "page" | "drawer";
}) {
  const { t } = useTranslation();
  const { formProps, register } = useCartForm();
  const [code, setCode] = useState("");
  const [submitted, setSubmitted] = useState<string | null>(null);
  const pending = useCart((state) => state.pending.discountCodes.size > 0);
  const codeErrors = useCart((state) =>
    submitted ? state.errors.discountCodes.get(submitted) : undefined,
  );
  // The store adds the code to the cart at once; Shopify then says whether it
  // applies. Once settled, with no error for it, an applicable code applied.
  const answered = Boolean(submitted) && !pending;
  const success =
    answered &&
    !codeErrors?.userErrors.length &&
    Boolean(
      discountCodes?.find(
        (d) =>
          d.code.toLowerCase() === submitted?.toLowerCase() && d.applicable,
      ),
    );
  const error = answered && !success;

  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-gray-900/50 data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out" />
      <Dialog.Content
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          setCode("");
          setSubmitted(null);
        }}
        className={cn(
          "fixed z-50 overflow-hidden",
          "rounded-2xl bg-white p-6 shadow-xl",
          "data-[state=open]:animate-slide-up data-[state=closed]:animate-slide-down",
          layout === "drawer"
            ? "w-[calc(100%-24px)] max-w-[461px] bottom-0 right-0 [--slide-up-from:100%] [--slide-down-duration:300ms] [--slide-down-to:100%]"
            : "w-[calc(100%-48px)] max-w-[400px] md:max-w-[461px] top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 [--slide-up-from:40px] [--slide-down-to:40px]",
        )}
        aria-describedby={undefined}
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <Dialog.Title asChild className="text-base">
            <div className="font-medium">{t("cart.discountCode")}</div>
          </Dialog.Title>
          <Dialog.Close asChild>
            <button
              type="button"
              className="-m-2 shrink-0 p-2"
              aria-label={t("cart.closeDialog")}
            >
              <XIcon size={16} />
            </button>
          </Dialog.Close>
        </div>

        <form
          className="space-y-4"
          {...formProps({
            beforeSubmit: (event) => {
              // An empty code, or one already on the cart, does nothing.
              const trimmed = code.trim();
              if (
                !trimmed ||
                discountCodes?.some(
                  (d) => d.code.toLowerCase() === trimmed.toLowerCase(),
                )
              ) {
                event.preventDefault();
                return;
              }
              setSubmitted(trimmed);
            },
          })}
        >
          <input
            {...register("discountCode", { value: code })}
            onChange={(e) => {
              setCode(e.target.value);
              setSubmitted(null);
            }}
            className="w-full p-3 border border-line-subtle rounded-lg"
            type="text"
            placeholder={t("cart.discountCode")}
            required
          />
          {success && (
            <Banner variant="success">{t("cart.discountApplied")}</Banner>
          )}
          {error && (
            <Banner variant="error">{t("cart.invalidDiscount")}</Banner>
          )}
          <Button
            // The register gives no `type`, assuming a plain <button>, which
            // submits; the theme's Button defaults to `type="button"`.
            type="submit"
            {...register("discount-apply")}
            className="w-full border-0 py-[18px] leading-tight! [--spinner-duration:400ms]"
            loading={pending}
            disabled={pending}
          >
            {t("cart.apply")}
          </Button>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  );
}

export function GiftCardDialog({
  layout = "drawer",
}: {
  appliedGiftCards?: CartData["appliedGiftCards"];
  layout?: "page" | "drawer";
}) {
  const { t } = useTranslation();
  const { refresh } = useCartActions();
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<
    "idle" | "applying" | "applied" | "failed"
  >("idle");
  const loading = status === "applying";

  // Hydrogen's cart handlers do not cover gift cards, so the code goes to the
  // theme's endpoint, which says whether Shopify applied it, and the store is
  // refreshed to show it.
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const giftCardCode = code.trim();
    if (!giftCardCode || loading) {
      return;
    }
    setStatus("applying");
    try {
      const { userErrors } = await postCartEndpoint<{ userErrors: unknown[] }>(
        CART_GIFT_CARDS_PATH,
        { intent: "add", giftCardCodes: [giftCardCode] },
      );
      setStatus(userErrors.length ? "failed" : "applied");
      refresh();
    } catch (error) {
      console.error("[cart] gift card could not be applied:", error);
      setStatus("failed");
    }
  }

  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-gray-900/50 data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out" />
      <Dialog.Content
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          setCode("");
          setStatus("idle");
        }}
        className={cn(
          "fixed z-50 overflow-hidden",
          "rounded-2xl bg-white p-6 shadow-xl",
          "data-[state=open]:animate-slide-up data-[state=closed]:animate-slide-down",
          layout === "drawer"
            ? "w-[calc(100%-24px)] max-w-[461px] bottom-0 right-0 [--slide-up-from:100%] [--slide-down-duration:300ms] [--slide-down-to:100%]"
            : "w-[calc(100%-48px)] max-w-[400px] md:max-w-[461px] top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 [--slide-up-from:40px] [--slide-down-to:40px]",
        )}
        aria-describedby={undefined}
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <Dialog.Title asChild className="text-base">
            <div className="font-medium">{t("cart.giftCard")}</div>
          </Dialog.Title>
          <Dialog.Close asChild>
            <button
              type="button"
              className="-m-2 shrink-0 p-2"
              aria-label={t("cart.closeDialog")}
            >
              <XIcon size={16} />
            </button>
          </Dialog.Close>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            className="w-full p-3 border border-line-subtle rounded-lg"
            type="text"
            name="giftCardCode"
            placeholder={t("cart.giftCard")}
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setStatus("idle");
            }}
            required
          />
          {status === "applied" && (
            <Banner variant="success">{t("cart.giftCardApplied")}</Banner>
          )}
          {status === "failed" && (
            <Banner variant="error">{t("cart.invalidGiftCard")}</Banner>
          )}
          <Button
            type="submit"
            className="w-full py-[18px] leading-tight! [--spinner-duration:400ms]"
            loading={loading}
            disabled={loading}
          >
            {t("cart.apply")}
          </Button>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
