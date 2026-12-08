import { expect, test } from "@playwright/test";
import {
  collectErrors,
  dismissPopups,
  PRODUCT_PATH,
  waitForCartStore,
} from "./helpers";

const PAGES = [
  "/",
  "/vi-vn",
  "/collections",
  PRODUCT_PATH,
  `/vi-vn${PRODUCT_PATH}`,
  "/search?q=a",
  "/cart",
  "/policies",
];

test.describe("Pages", () => {
  for (const path of PAGES) {
    test(`${path} renders and hydrates without errors`, async ({ page }) => {
      const errors = collectErrors(page);
      const response = await page.goto(path, { waitUntil: "networkidle" });
      expect(response?.status()).toBe(200);
      await expect(page.locator("main")).toBeVisible();
      expect(errors).toEqual([]);
    });
  }

  test("a collection from the collections page renders", async ({ page }) => {
    await page.goto("/collections");
    const href = await page
      .locator('main a[href*="/collections/"]')
      .first()
      .getAttribute("href");
    expect(href).toBeTruthy();
    const response = await page.goto(href as string);
    expect(response?.status()).toBe(200);
    await expect(
      page.locator('main a[href*="/products/"]').first(),
    ).toBeVisible();
  });
});

test.describe("Shopify runtime", () => {
  // `<ShopifyScripts>` must have created the analytics bus, and the cart
  // store must have wired Standard Actions to `/api/cart`. The second failed
  // on most loads until `entry.client.tsx` waited for the script to load.
  test("the analytics bus exists and Standard Actions use the cart endpoint", async ({
    page,
  }) => {
    await page.goto(PRODUCT_PATH, { waitUntil: "networkidle" });
    expect(await page.evaluate(() => Boolean(window.Shopify?.analytics))).toBe(
      true,
    );
    await waitForCartStore(page);
  });

  test("WebMCP is not loaded", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    const html = await page.content();
    expect(html.toLowerCase()).not.toContain("webmcp");
    await dismissPopups(page);
  });
});

test.describe("Server routes", () => {
  test("/account sends a guest to sign in", async ({ request }) => {
    const response = await request.get("/account", { maxRedirects: 0 });
    expect(response.status()).toBe(302);
    expect(response.headers().location).toContain("/account/login");
  });

  test("classic pagination links are redirected permanently", async ({
    request,
  }) => {
    const response = await request.get(
      "/collections?cursor=abc&direction=next",
      {
        maxRedirects: 0,
      },
    );
    expect(response.status()).toBe(301);
    expect(response.headers().location).toContain("after=abc");
  });

  // AI shopping agents look for it here (Weaverse/maison#8).
  test("/.well-known/ucp serves the store's UCP profile", async ({
    request,
  }) => {
    const response = await request.get("/.well-known/ucp", {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("application/json");
    expect(response.headers()["set-cookie"]).toBeUndefined();
    expect(response.headers()["cache-control"]).toContain("public");
    const profile = await response.json();
    expect(profile.ucp?.version).toBe("2026-08-25");
  });

  test("pages advertise the UCP profile in the head and a Link header", async ({
    page,
  }) => {
    const response = await page.goto("/", { waitUntil: "domcontentloaded" });
    expect(response?.headers().link).toContain('</.well-known/ucp>; rel="ucp"');
    await expect(page.locator('head link[rel="ucp"]')).toHaveAttribute(
      "href",
      "/.well-known/ucp",
    );
  });
});
