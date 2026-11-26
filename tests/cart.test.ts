import { expect, type Page, test } from "@playwright/test";
import {
  collectErrors,
  dismissPopups,
  PRODUCT_PATH,
  waitForCartStore,
} from "./helpers";

/** Waits for the next change the page sends to the theme's cart endpoint. */
function cartChange(page: Page) {
  return page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/cart" &&
      response.request().method() === "POST",
  );
}

/** Adds one unit of the variant list's first row, as a guest. */
async function addFromVariantList(page: Page) {
  await page.goto(PRODUCT_PATH, { waitUntil: "networkidle" });
  await dismissPopups(page);
  await waitForCartStore(page);
  const changed = cartChange(page);
  await page
    .locator('button[aria-label="Increase quantity"]:visible')
    .first()
    .click();
  expect((await changed).status()).toBe(200);
  await expect(page.locator(".cart-count").first()).toHaveText("1");
}

test.describe("Guest cart", () => {
  test("adds from the variant list, changes and removes on the cart page", async ({
    page,
    context,
  }) => {
    const errors = collectErrors(page);
    await addFromVariantList(page);

    // The cart cookie and the signed ownership marker are both set.
    const cookies = (await context.cookies()).map((cookie) => cookie.name);
    expect(cookies).toEqual(expect.arrayContaining(["cart", "session"]));

    await page.goto("/cart", { waitUntil: "networkidle" });
    await dismissPopups(page);
    const quantity = page.locator("main [data-test=item-quantity]:visible");
    await expect(quantity).toHaveCount(1);
    await expect(quantity).toHaveValue("1");

    let changed = cartChange(page);
    await page.getByRole("button", { name: "Increase quantity by 1" }).click();
    expect((await changed).status()).toBe(200);
    await expect(quantity).toHaveValue("2");

    changed = cartChange(page);
    await page.getByRole("button", { name: "Remove" }).click();
    expect((await changed).status()).toBe(200);
    await expect(quantity).toHaveCount(0);

    expect(errors).toEqual([]);
  });

  test("a guest checks out through Shopify", async ({ page }) => {
    await addFromVariantList(page);
    await page.goto("/cart", { waitUntil: "networkidle" });
    const checkout = page.locator('main a:has-text("Checkout")').first();
    // A guest is not B2Bridge's to charge: the cart links to Shopify checkout.
    await expect(checkout).toHaveAttribute("href", /\/cart\/c\/|\/checkouts\//);

    // Hydrogen's `/checkout` sends the guest's cart to the same place.
    const response = await page.request.get("/checkout", { maxRedirects: 0 });
    expect(response.status()).toBe(302);
    expect(response.headers().location).toMatch(/\/cart\/c\/|\/checkouts\//);
  });
});

test.describe("Standard Actions timing", () => {
  // Hydration waits up to 3 s for the script (`entry.client.tsx`); a slower
  // one is caught by remounting the cart store once (`useCartStoreKey`).
  test("a script slower than the hydration wait still wires the cart", async ({
    page,
    context,
  }) => {
    await context.route("**/storefront/standard-actions.js", async (route) => {
      const response = await route.fetch();
      await new Promise((resolve) => setTimeout(resolve, 5000));
      await route.fulfill({ response });
    });
    await addFromVariantList(page);
  });

  test("a script on time does not remount the page", async ({ page }) => {
    // Hydration reuses the server's DOM; a remount of the cart store's
    // subtree replaces it, header included.
    await page.addInitScript(() => {
      const flags = window as { __headerRemoved?: boolean };
      new MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.removedNodes) {
            if (
              node instanceof Element &&
              (node.tagName === "HEADER" || node.querySelector("header"))
            ) {
              flags.__headerRemoved = true;
            }
          }
        }
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto(PRODUCT_PATH, { waitUntil: "networkidle" });
    await waitForCartStore(page);
    await page.waitForTimeout(2000);
    expect(
      await page.evaluate(
        () =>
          (window as { __headerRemoved?: boolean }).__headerRemoved ?? false,
      ),
    ).toBe(false);
  });
});
