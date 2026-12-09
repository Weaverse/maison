import { fileURLToPath } from "node:url";
import { oxygen } from "@shopify/mini-oxygen/vite";
import { defineConfig, type PluginOption } from "vite";
import baseConfig from "../vite.config";

// Keep the storefront config, with two changes for check-dev-runtime.mjs:
// - env files load only from the empty temporary directory the probe creates,
//   so local .env values cannot change the result or reach the worker;
// - MiniOxygen runs scripts/fixtures/runtime-worker.ts, which imports the real
//   server.ts and checks its configuration guard, instead of server.ts itself.
const entry = fileURLToPath(
  new URL("./fixtures/runtime-worker.ts", import.meta.url),
);

export default defineConfig(async (environment) => {
  const config =
    typeof baseConfig === "function"
      ? await baseConfig(environment)
      : await baseConfig;
  // vite.config.ts spreads oxygen() into a flat list; one level is enough.
  const plugins: PluginOption[] = [...(config.plugins ?? [])];
  const index = plugins.findIndex(
    (plugin) =>
      plugin &&
      typeof plugin === "object" &&
      "name" in plugin &&
      plugin.name === "oxygen:main",
  );
  if (index === -1) {
    throw new Error("vite.config.ts no longer registers the oxygen() plugin");
  }
  plugins.splice(index, 1, ...oxygen({ entry }));
  return {
    ...config,
    plugins,
    envDir: process.env.MAISON_RUNTIME_ENV_DIR,
  };
});
