import { defineConfig, devices } from "@playwright/test";

declare const process: { env: Record<string, string | undefined> };

/**
 * E2E tests run a production build against the store in `.env`
 * (`npm run preview`, port 3456). Set `E2E_BASE_URL` to test a running
 * storefront instead (an Oxygen preview, for instance); no server is started
 * then.
 *
 * The tests act as a guest. They create real carts on the store through the
 * Storefront API (carts, never orders) and stop before Shopify's checkout.
 * Signed-in and B2B flows need a Customer Account sign-in and are checked by
 * hand (see the PR's checklist).
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3456";

export default defineConfig({
  testDir: "./tests",
  timeout: 60 * 1000,
  expect: { timeout: 10 * 1000 },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1400, height: 900 },
      },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run preview",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 5 * 60 * 1000,
      },
});
