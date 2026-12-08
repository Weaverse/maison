import { type RouteConfig, route } from "@react-router/dev/routes";
import { flatRoutes } from "@react-router/fs-routes";

// Manual route definitions can be added to this array, in addition to or instead of using the `flatRoutes` file-based routing convention.
// See https://remix.run/docs/en/main/guides/routing for more details
// Hydrogen 2026.10 serves its own routes from `server.ts` instead of
// injecting them here, so there is no `hydrogenRoutes()` wrapper.
export default [
  // APIs. Keep reviews on its own path rather than folding it into the product
  // route as an optional `/reviews?` segment: a dynamic segment never matches
  // across a slash, so as two distinct paths neither can swallow the other's
  // URL, whatever order they appear in.
  route(
    "/:locale?/api/product/:productHandle/reviews",
    "routes/api/reviews.ts",
  ),
  route(
    "/:locale?/api/product/:productHandle",
    "routes/api/product.$productHandle.ts",
  ),
  // Agent instructions (agents.md, llms.txt), served as Markdown by
  // `serveAgentsMd` from `@weaverse/hydrogen`.
  route("agents.md", "routes/api/agents-md.ts", { id: "agents-md" }),
  route("llms.txt", "routes/api/agents-md.ts", { id: "llms-txt" }),
  route("llms-full.txt", "routes/api/agents-md.ts", { id: "llms-full-txt" }),
  // Flat routes for all other files in the routes directory
  ...(await flatRoutes()),
] satisfies RouteConfig;
