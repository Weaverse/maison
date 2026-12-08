import type { LoaderFunctionArgs } from "react-router";
import { serveAgentsMd } from "@weaverse/hydrogen/react-router";

/**
 * Serves the store's agent instructions at `/agents.md`, `/llms.txt` and
 * `/llms-full.txt` as Markdown (see `app/routes.ts`).
 */
export function loader({ request, context }: LoaderFunctionArgs) {
  return serveAgentsMd({ request, storefront: context.storefront });
}
