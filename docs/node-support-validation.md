# Node support validation

Maison supports Node.js `^22.18.0 || ^24.11.0` with published dependencies and
the committed npm lockfile. This validation started from main merge commit
`f33ad885e72af040cd46464ec2b0eb781e6e13fb` (v2026.12.9). The probe and
workflow evidence below is for commit `976c70a5` on top of it, which changes
no dependency: `package.json` and `package-lock.json` are identical to
`f33ad885`. The SHA-256 of `package-lock.json` is
`f5567e0d9e8b4941772b35a55c1e44c2b47527aae8dcc2c342a880c6e9b95edb`.

## Runtime probe

`scripts/check-dev-runtime.mjs` starts Maison's actual `vite dev` command
through `scripts/runtime-vite.config.ts`. That config keeps the storefront
config but loads env files only from an empty temporary directory, and points
MiniOxygen at `scripts/fixtures/runtime-worker.ts`. Merchant variables are
also removed from the child process environment. The probe first empties the
Vite optimizer cache, then requires the Vite client, transformed
`app/entry.client.tsx`, and one optimized dependency to return HTTP 200.

The fixture worker imports the real `server.ts` and calls its fetch handler
with an empty `SESSION_SECRET`. It answers 200 only when that handler returns
HTTP 500 and reports an `Error` with the exact message
`SESSION_SECRET environment variable is not set` raised from
`createAppContext` in `app/.server/context.ts`; any other failure fails the
probe. The probe finally requires both `node_modules/.vite/deps` and
`node_modules/.vite/deps_ssr` to have been recreated.

The fixture also throws when `SESSION_SECRET`, the store domain, either
Storefront token or the Weaverse project id reaches the worker, so a local
`.env` leaking through is a probe failure rather than an assumption. The probe
script itself reads a local `.env`, when present, only to redact its secret
values from the saved diagnostics log.

## Local evidence on macOS arm64 (commit `976c70a5`)

Fresh clones, with dependencies installed by npm 10.9.8 and the remaining
steps run by `npm run` on the same Node version:

| Node | Install / graph | Typecheck / translations | Unit tests | Build | Runtime probe |
| --- | --- | --- | --- | --- | --- |
| 22.18.0 | `npm ci --engine-strict` and selected `npm ls` exited 0 | Passed | 99/99 | Passed | Passed |
| 24.11.0 | `npm ci --engine-strict` and selected `npm ls` exited 0 | Passed | 99/99 | Passed | Passed |

In the working checkout on Node 24.19.0 with npm 11.17.0, `npm run check`
reported 0 errors and 107 warnings, `npm run typecheck` passed with two allowed
GraphQL deprecation warnings, and the probe passed with a `.env` holding real
store credentials present.

Run on Node 24.19.0 in throwaway copies of the same code, these checks failed
as intended:

- a different expected guard message;
- a different expected stack origin;
- a runtime config that cannot find the `oxygen()` plugin;
- a `.env` with store values present and the `envDir` override removed
  (`Store configuration reached the worker: SESSION_SECRET,PUBLIC_STORE_DOMAIN`).

With the override in place, the same `.env` copy passed.

These are local macOS results only. The stack-origin check in particular has
not yet run on Windows paths.

## Cross-platform compatibility workflow

`.github/workflows/node22-support.yml` checks Node 22.18.0, the current 22.x,
24.11.0, and the current 24.x on Ubuntu, macOS, and Windows. Each job uses npm
10.9.8, a strict clean install, selected dependency-graph checks, typecheck,
translations, unit tests, build, and the credential-free Vite runtime probe.
It runs by hand, and on pull requests that change `package.json`,
`package-lock.json`, `.npmrc` or the probe files; other changes use the single
Ubuntu CI job.

[Run 48033908119](https://github.com/Weaverse/maison/actions/runs/48033908119)
passed all 12 jobs on December 8, 2026, for branch commit `25459ea5`. GitHub
tested it as pull request merge commit `b8a594ea` on top of `main` at
`f33ad885`, which had no other changes, so the tested tree is `25459ea5`. Every
job recorded lockfile SHA-256
`f5567e0d9e8b4941772b35a55c1e44c2b47527aae8dcc2c342a880c6e9b95edb`.

| Node | Ubuntu | macOS | Windows |
| --- | --- | --- | --- |
| 22.18.0 | Passed | Passed | Passed |
| 22.x (resolved 22.23.5) | Passed | Passed | Passed |
| 24.11.0 | Passed | Passed | Passed |
| 24.x (resolved 24.22.3) | Passed | Passed | Passed |

Every job printed the probe's final pass line, so the fixture worker matched
the `app/.server/context.ts` stack origin on Windows paths too. All four
Windows probes passed on their first attempt; the one-time restart was not
used. On Windows the typecheck step ran `react-router typegen` and
`tsc --noEmit` without `hydrogen gql check` (see below).

The first run,
[48032616018](https://github.com/Weaverse/maison/actions/runs/48032616018)
for `ea0e9760`, passed on Ubuntu and failed all macOS and Windows jobs at the
typecheck step, before the probe: `tsc` ran out of heap on macOS, and
`hydrogen gql check` failed on Windows. `25459ea5` addressed both.

The credential-free probe is not evidence of real Shopify catalog or Studio
behavior.

## Storefront and Studio acceptance

Checked manually on December 9, 2026, against commit `7faf88e7` in a fresh
clone, installed with `npm@10.9.8 ci --engine-strict`, and run with
`npm run dev` on Node 24.19.0 (npm 11.17.0), macOS arm64, Google Chrome
158.0.8127.108. A disposable Shopify store and Weaverse project were used;
their identifiers are intentionally not recorded here.

| Check | Result | How it was verified |
| --- | --- | --- |
| Home, product and collection pages outside Studio | Passed | HTTP 200 with real catalog data: 16 products on `/products`, a product page with price, images from the Shopify CDN and `og:type=product`, and a collection page with its products and price filter |
| Studio connects to the local preview `http://localhost:3456` | Passed | Observed in Studio |
| A section edit appears in the preview (revalidation) | Passed | A heading changed to a marker string, observed in the Studio preview before publishing |
| Publish persists | Passed | After publishing, the server-rendered home page outside Studio contained the marker in the heading |
| Reload and reconnect | Passed | Studio reloaded and reconnected; after restarting `npm run dev` (new process) the published marker was still rendered |
| Revert | Passed | After reverting and publishing again, the marker no longer appeared on the home page |

At first the Studio product picker in section settings was empty. The QA
checkout's `.env` held incorrect values; after correcting them and restarting
the dev server the picker listed the store's products. This was a
configuration problem, not a Node runtime issue.

This covers Node 24 on macOS only; the other runtimes and operating systems
are covered by the credential-free workflow above, not by a manual Studio
check.

## Outstanding acceptance

- `hydrogen gql check` (the last stage of `npm run typecheck`) fails on
  Windows before checking any document. Hydrogen's CLI passes the schema to
  gql.tada as an absolute path, and on Windows `D:\...\storefront.schema.json`
  parses as a URL with protocol `d:`, so gql.tada tries to fetch it and reports
  `[Network] fetch failed`. This is an upstream Hydrogen CLI / gql.tada defect.
  The Windows jobs run `react-router typegen` and `tsc --noEmit`; the GraphQL
  document check is covered on Linux and macOS only.
- `tsc --noEmit` reaches about 2.7 GB resident memory, on `main` as well. On
  hosted macOS runners (7 GB) it exceeds Node's default heap limit, so the
  workflow gives the type checker a 4 GB heap. Developers on 8 GB machines may
  need `NODE_OPTIONS=--max-old-space-size=4096` for `npm run typecheck`.
- Fresh onboarding through a published Weaverse CLI release remains tracked
  by [Weaverse/weaverse#565](https://github.com/Weaverse/weaverse/issues/565).
- The published MiniOxygen 4.3.0 security gaps are recorded separately in
  [node-upstream-security.md](node-upstream-security.md). They are not hidden
  or counted as passing theme checks.
