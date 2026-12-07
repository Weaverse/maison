import { expect, test } from "@playwright/test";
import { dismissPopups } from "./helpers";

// The footer chooses the display language only: the market, its prices and
// the cart stay as they are.
test("the footer switches the display language, not the market", async ({
  page,
}) => {
  let buyerIdentityUpdates = 0;
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().includes("/api/cart/buyer-identity")
    ) {
      buyerIdentityUpdates += 1;
    }
  });

  await page.goto("/", { waitUntil: "networkidle" });
  await dismissPopups(page);
  const selector = page.locator("footer").getByRole("button", {
    name: "Language",
  });
  await expect(selector).toHaveText("English");
  await selector.click();
  await page.getByRole("button", { name: /Canada.*Tiếng Việt/ }).click();

  await expect(page).toHaveURL(/\/vi-ca\/?$/);
  await expect(page.locator("html")).toHaveAttribute("lang", /^vi/i);
  await expect(page.locator("main")).toContainText("CA$");
  // Studio's Vietnamese content (stored under vi-VN) on Canada's market.
  await expect(
    page.getByRole("link", { name: "Trang chủ" }).first(),
  ).toBeVisible();
  await expect(
    page.locator("footer").getByRole("button", { name: "Language" }),
  ).toHaveText("Tiếng Việt");
  expect(buyerIdentityUpdates).toBe(0);
});
