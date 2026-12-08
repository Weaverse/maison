// Node resolve hook for the unit tests: maps the app's `~/` alias to `app/`,
// and resolves extensionless relative imports between app modules, trying
// the extensions TypeScript would. Only `.ts` modules are reachable this way;
// the tests import no `.tsx`.
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const APP = new URL("../../app/", import.meta.url);

function firstExisting(base) {
  for (const candidate of [`${base}.ts`, `${base}/index.ts`, base]) {
    if (existsSync(candidate)) {
      return pathToFileURL(candidate).href;
    }
  }
  return null;
}

export async function resolve(specifier, context, next) {
  if (specifier.startsWith("~/")) {
    const found = firstExisting(
      fileURLToPath(new URL(specifier.slice(2), APP)),
    );
    if (found) {
      return next(found, context);
    }
  }
  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    context.parentURL?.startsWith(APP.href) &&
    !/\.[cm]?[jt]sx?$/.test(specifier)
  ) {
    const found = firstExisting(
      fileURLToPath(new URL(specifier, context.parentURL)),
    );
    if (found) {
      return next(found, context);
    }
  }
  return next(specifier, context);
}
