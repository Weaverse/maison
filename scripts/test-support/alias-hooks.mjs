// Node resolve hook for the unit tests: maps the app's `~/` alias to `app/`,
// trying the extensions TypeScript would. Only `.ts` modules are reachable
// this way; the tests import no `.tsx`.
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const APP = new URL("../../app/", import.meta.url);

export async function resolve(specifier, context, next) {
  if (specifier.startsWith("~/")) {
    const base = fileURLToPath(new URL(specifier.slice(2), APP));
    for (const candidate of [`${base}.ts`, `${base}/index.ts`, base]) {
      if (existsSync(candidate)) {
        return next(pathToFileURL(candidate).href, context);
      }
    }
  }
  return next(specifier, context);
}
