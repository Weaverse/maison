// Validates every `gql()` document with `hydrogen gql check`, failing on
// errors and on warnings (deprecated fields) except the ones listed below.
//
// `hydrogen gql check --fail-on-warn` has no way to accept one known warning,
// so this runs the check without it and decides here. Each allowed warning is
// matched by file and message, not line, and an entry that no longer matches
// fails the check so the list cannot outlive the code it excuses.

import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const ALLOWED_WARNINGS = [
  {
    file: "app/graphql/queries.ts",
    message: "The field Localization.market is deprecated.",
    reason:
      "B2Bridge needs the market id to apply a rule's market restrictions, and " +
      "Storefront API 2026-10 has no replacement field yet (Shopify points to " +
      "market metafields: https://shopify.dev/docs/apps/build/markets/migrate-to-market-metafields). " +
      "Remove this entry when B2Bridge moves off `Localization.market`.",
  },
  {
    file: "app/graphql/company-location-market-query.account.ts",
    message: "The field CompanyLocation.market is deprecated.",
    reason:
      "B2Bridge needs the selected company location's geographic market id " +
      "to apply its price-list rules. The Customer Account API currently " +
      "provides that id through CompanyLocation.market; remove this entry " +
      "when a supported replacement is available.",
  },
];

const SUMMARY = /(\d+) problems? \((\d+) errors?, (\d+) warnings?\)/;
// oxlint-disable-next-line no-control-regex -- matching terminal escapes is the point
const ANSI_ESCAPE = /\u001b\[[0-9;]*[A-Za-z]/g;

/**
 * Decides a `hydrogen gql check` run from its output. Returns the reasons it
 * fails, or none when it passes.
 *
 * The output is `path/to/file.ts` on its own line, then one
 * `  12:7<TAB>warn<TAB>message` line per diagnostic, then a summary line
 * (`1 problems (0 errors, 1 warnings)`). Anything it cannot read fails: the
 * summary is required whenever a diagnostic is listed or a warning is allowed,
 * and its counts must match the lines read, so a change in the output format
 * cannot pass as a clean run.
 */
export function evaluateGqlCheck(
  rawOutput,
  allowedWarnings = ALLOWED_WARNINGS,
) {
  // On GitHub Actions the reporter colours its output, and a reset code lands
  // in front of every file name after the first (`\x1b[0;27mapp/...`), which
  // then matched no allowed warning: the check failed in CI and passed locally.
  const output = rawOutput.replace(ANSI_ESCAPE, "");
  const diagnostics = [];
  let file;
  for (const line of output.split("\n")) {
    const entry = line.match(/^\s+\d+:\d+\t(\w+)\t(.*)$/);
    if (entry) {
      diagnostics.push({ file, level: entry[1], message: entry[2] });
    } else if (/^\S.*\.(?:[cm]?[jt]sx?)$/.test(line.trim())) {
      file = line.trim();
    }
  }
  const errors = diagnostics.filter(({ level }) => level === "error");
  const warnings = diagnostics.filter(({ level }) => level === "warn");

  const summary = output.match(SUMMARY);
  if (!summary && (diagnostics.length || allowedWarnings.length)) {
    return [
      "could not find the summary line of `hydrogen gql check`; its output format may have changed.",
    ];
  }
  if (
    summary &&
    (Number(summary[2]) !== errors.length ||
      Number(summary[3]) !== warnings.length)
  ) {
    return [
      `could not read the diagnostics (summary says ${summary[2]} errors and ${summary[3]} warnings, parsed ${errors.length} and ${warnings.length}).`,
    ];
  }

  const isAllowed = (diagnostic, allowed) =>
    diagnostic.file === allowed.file &&
    diagnostic.message.startsWith(allowed.message);

  return [
    ...errors.map(({ file: path, message }) => `error in ${path}: ${message}`),
    ...warnings
      .filter(
        (warning) =>
          !allowedWarnings.some((allowed) => isAllowed(warning, allowed)),
      )
      .map(
        ({ file: path, message }) =>
          `unexpected warning in ${path}: ${message}`,
      ),
    ...allowedWarnings
      .filter(
        (allowed) => !warnings.some((warning) => isAllowed(warning, allowed)),
      )
      .map(
        ({ file: path, message }) =>
          `allowed warning no longer reported, remove it from scripts/gql-check.mjs: ${path}: ${message}`,
      ),
  ];
}

function main() {
  const result = spawnSync("npx", ["hydrogen", "gql", "check"], {
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" },
    shell: process.platform === "win32",
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  process.stdout.write(output);

  if (result.status !== 0) {
    console.error("\ngql-check: `hydrogen gql check` failed.");
    process.exit(result.status ?? 1);
  }

  const failures = evaluateGqlCheck(output);
  if (failures.length) {
    for (const failure of failures) {
      console.error(`gql-check: ${failure}`);
    }
    process.exit(1);
  }
  if (ALLOWED_WARNINGS.length) {
    console.log(
      `\ngql-check: passed, with ${ALLOWED_WARNINGS.length} allowed warning(s) listed in scripts/gql-check.mjs.`,
    );
  }
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
