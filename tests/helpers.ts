import { expect, type Page } from "@playwright/test";

/** A product whose page has the variant list. Override with `E2E_PRODUCT`. */
export const PRODUCT_PATH = `/products/${
  (globalThis as { process?: { env: Record<string, string | undefined> } })
    .process?.env.E2E_PRODUCT ?? "organic-cotton-gauze-duvet-cover"
}`;

/** Page errors and console errors seen on `page`, for asserting none. */
export function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  return errors;
}

/** Closes the newsletter popup, which covers the page on a first visit. */
export async function dismissPopups(page: Page) {
  const dialog = page.locator("[role=dialog]:visible");
  if (await dialog.count()) {
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
}

/** Waits until the cart store has wired Standard Actions to `/api/cart`. */
export async function waitForCartStore(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => window.Shopify?.actions?.updateCart?.isDefault?.() === false,
      ),
    )
    .toBe(true);
}
