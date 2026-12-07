import assert from "node:assert/strict";
import test from "node:test";
import { evaluateGqlCheck } from "./gql-check.mjs";

const ALLOWED = [
  {
    file: "app/graphql/queries.ts",
    message: "The field Localization.market is deprecated.",
  },
];

const MARKET_WARNING =
  "  144:7\twarn\tThe field Localization.market is deprecated. This `market` field will be removed in a future version of the API.";

function output(lines, summary) {
  return `${lines.join("\n")}\n\n${summary ?? ""}\n`;
}

test("the allowed warning passes", () => {
  assert.deepEqual(
    evaluateGqlCheck(
      output(
        ["app/graphql/queries.ts", MARKET_WARNING],
        "⚠ 1 problems (0 errors, 1 warnings)",
      ),
      ALLOWED,
    ),
    [],
  );
});

test("a new deprecated field fails", () => {
  const failures = evaluateGqlCheck(
    output(
      [
        "app/graphql/queries.ts",
        MARKET_WARNING,
        "app/routes/x.tsx",
        "  3:5\twarn\tThe field Cart.discountAllocations is deprecated.",
      ],
      "⚠ 2 problems (0 errors, 2 warnings)",
    ),
    ALLOWED,
  );
  assert.equal(failures.length, 1);
  assert.match(failures[0], /unexpected warning in app\/routes\/x\.tsx/);
});

test("output without its summary line fails", () => {
  // A changed format that still lists the known warning, and one that lists
  // nothing it can read: neither may pass.
  assert.match(
    evaluateGqlCheck(
      output(["app/graphql/queries.ts", MARKET_WARNING]),
      ALLOWED,
    )[0],
    /could not find the summary line/,
  );
  assert.match(
    evaluateGqlCheck("Checked 42 documents.\n", ALLOWED)[0],
    /could not find the summary line/,
  );
});

test("a summary that disagrees with the lines read fails", () => {
  assert.match(
    evaluateGqlCheck(
      output(
        ["app/graphql/queries.ts", MARKET_WARNING],
        "⚠ 2 problems (0 errors, 2 warnings)",
      ),
      ALLOWED,
    )[0],
    /could not read the diagnostics/,
  );
});

test("an allowed warning that is no longer reported fails", () => {
  assert.match(
    evaluateGqlCheck(
      output([], "✔ 0 problems (0 errors, 0 warnings)"),
      ALLOWED,
    )[0],
    /no longer reported/,
  );
});

test("errors fail", () => {
  assert.match(
    evaluateGqlCheck(
      output(
        [
          "app/graphql/queries.ts",
          MARKET_WARNING,
          "app/routes/y.tsx",
          "  9:1\terror\tCannot query field nope on type Shop.",
        ],
        "✖ 2 problems (1 errors, 1 warnings)",
      ),
      ALLOWED,
    )[0],
    /error in app\/routes\/y\.tsx/,
  );
});

test("a clean run with nothing allowed passes without a summary", () => {
  assert.deepEqual(evaluateGqlCheck("", []), []);
});

test("coloured output, as GitHub Actions prints it, reads the same", () => {
  // Captured from CI on PR #28: a reset code before the second file name.
  const ciOutput = [
    "app/graphql/queries.ts",
    "  144:7\twarn\tThe field Localization.market is deprecated.",
    "",
    "\u001b[0;27mapp/graphql/company-location-market-query.account.ts",
    "  8:7\twarn\tThe field CompanyLocation.market is deprecated.",
    "",
    "\u001b[0;27m⚠ 2 problems (0 errors, 2 warnings)",
  ].join("\n");
  const allowed = [
    {
      file: "app/graphql/queries.ts",
      message: "The field Localization.market is deprecated.",
    },
    {
      file: "app/graphql/company-location-market-query.account.ts",
      message: "The field CompanyLocation.market is deprecated.",
    },
  ];
  assert.deepEqual(evaluateGqlCheck(ciOutput, allowed), []);
});
