import { createElement } from "react";
import { renderToString } from "react-dom/server";
import storefront from "../../server";

// Used only by check-dev-runtime.mjs through runtime-vite.config.ts, never by
// the production entry point. Importing the real server exercises its
// complete SSR module graph.
export default {
  async fetch(request: Request, env: Env, context: ExecutionContext) {
    if (new URL(request.url).pathname === "/__maison_runtime_probe") {
      // The probe must run without store configuration. A merchant value here
      // means a local .env reached the worker despite runtime-vite.config.ts.
      const leaked = [
        "SESSION_SECRET",
        "PUBLIC_STORE_DOMAIN",
        "PUBLIC_STOREFRONT_API_TOKEN",
        "PRIVATE_STOREFRONT_API_TOKEN",
        "WEAVERSE_PROJECT_ID",
      ].filter((key) => Boolean((env as Record<string, unknown>)[key]));
      if (leaked.length > 0) {
        throw new Error(`Store configuration reached the worker: ${leaked}`);
      }
      // Exercise the real fetch handler without querying a merchant store.
      // A generic HTTP 500 is insufficient: require the exact config guard.
      const errors: unknown[] = [];
      const reportError = console.error;
      console.error = (...items: unknown[]) => errors.push(...items);
      let response: Response;
      try {
        response = await storefront.fetch(
          request,
          { ...env, SESSION_SECRET: "" },
          context,
        );
      } finally {
        console.error = reportError;
      }
      const guarded =
        response.status === 500 &&
        errors.some(
          (error) =>
            error instanceof Error &&
            error.message ===
              "SESSION_SECRET environment variable is not set" &&
            /createAppContext[\s\S]*app[\\/]\.server[\\/]context\.ts/.test(
              error.stack ?? "",
            ),
        );
      if (!guarded) {
        for (const error of errors) {
          reportError(error);
        }
        throw new Error(
          "Storefront fetch did not reach its configuration guard",
        );
      }
      return Response.json({
        serverConfigurationGuard: true,
        html: renderToString(createElement("p", null, "Maison runtime check")),
      });
    }
    return storefront.fetch(request, env, context);
  },
};
