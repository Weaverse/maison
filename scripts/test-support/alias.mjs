// `node --import ./scripts/test-support/alias.mjs`: lets the unit tests load
// modules that import through the app's `~/` alias.
import { register } from "node:module";

register("./alias-hooks.mjs", import.meta.url);
