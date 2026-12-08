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
The workflow can be triggered manually. During its initial PR it also runs
when Node/toolchain files change; ordinary changes continue to use the single
Ubuntu CI job.

| Node | Ubuntu | macOS | Windows |
| --- | --- | --- | --- |
| 22.18.0 | Pending | Pending | Pending |
| Current 22.x | Pending | Pending | Pending |
| 24.11.0 | Pending | Pending | Pending |
| Current 24.x | Pending | Pending | Pending |

Record the exact commit, lockfile hash, workflow run URL, and any Windows
retry outcomes here after the workflow completes. Do not interpret the
credential-free probe as evidence of real Shopify catalog or Studio behavior.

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

- Validate home, product, and collection rendering plus Studio connection,
  editing, revalidation, publishing, persistence, and reload against an
  approved disposable store and project on this candidate.
- Fresh onboarding through a published Weaverse CLI release remains tracked
  by [Weaverse/weaverse#565](https://github.com/Weaverse/weaverse/issues/565).
- The published MiniOxygen 4.3.0 security gaps are recorded separately in
  [node-upstream-security.md](node-upstream-security.md). They are not hidden
  or counted as passing theme checks.
