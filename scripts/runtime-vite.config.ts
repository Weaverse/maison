import baseConfig from "../vite.config";
import { defineConfig } from "vite";

// Keep the storefront config, but load env files only from the empty temporary
// directory created by check-dev-runtime.mjs. This prevents local .env values
// from changing the result or reaching the child process.
export default defineConfig(async (environment) => {
  const config =
    typeof baseConfig === "function"
      ? await baseConfig(environment)
      : await baseConfig;
  return {
    ...config,
    envDir: process.env.MAISON_RUNTIME_ENV_DIR,
  };
});
