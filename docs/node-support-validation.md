# Node support validation

Maison supports Node.js `^22.18.0 || ^24.11.0` with published dependencies and
the committed npm lockfile. The release candidate used to start this validation
is main merge commit `f33ad885e72af040cd46464ec2b0eb781e6e13fb`
(v2026.12.9). The SHA-256 of its `package-lock.json` is
`f5567e0d9e8b4941772b35a55c1e44c2b47527aae8dcc2c342a880c6e9b95edb`.

## Local validation on macOS arm64

The credential-free `scripts/check-dev-runtime.mjs` probe passed on the
candidate with Node 22.18.0, 24.11.0, and 24.19.0. It starts Maison's actual
`vite dev` command through `scripts/runtime-vite.config.ts`, which keeps the
storefront config but loads env files only from an empty directory and points
MiniOxygen at `scripts/fixtures/runtime-worker.ts`. Merchant variables are
also removed from the child process. The probe first empties the Vite
optimizer cache, then requires the Vite client, transformed
`app/entry.client.tsx`, and one optimized dependency to return HTTP 200.

The fixture worker imports the real `server.ts` and calls its fetch handler
with an empty `SESSION_SECRET`. It answers 200 only when that handler returns
HTTP 500 and reports an `Error` with the exact message
`SESSION_SECRET environment variable is not set` raised from
`createAppContext` in `app/.server/context.ts`; any other failure fails the
probe. The probe finally requires both `node_modules/.vite/deps` and
`node_modules/.vite/deps_ssr` to have been recreated.

Negative checks failed as intended: a different expected guard message, a
different expected stack origin, and a runtime config that cannot find the
`oxygen()` plugin. With a `.env` file holding credentials in the checkout,
the probe still passed without reading it.

Fresh `npm ci --engine-strict --no-audit --no-fund` passed on both minimums:
Node 22.18.0 with its bundled npm 10.9.3 and Node 24.11.0 with its bundled
npm 11.6.1. `npm run build` passed on Node 24.11.0. On Node 24.19.0,
`npm run check` completed with 0
errors and 107 warnings, `npm run typecheck` passed with two allowed GraphQL
deprecation warnings, `npm run i18n:check` passed, and `npm run test:unit`
passed 99/99. These were run against the local candidate; the 12-job
cross-platform workflow has not run yet.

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

- Validate home, product, and collection rendering plus Studio connection,
  editing, revalidation, publishing, persistence, and reload against an
  approved disposable store and project on this candidate.
- Fresh onboarding through a published Weaverse CLI release remains tracked
  by [Weaverse/weaverse#565](https://github.com/Weaverse/weaverse/issues/565).
- The published MiniOxygen 4.3.0 security gaps are recorded separately in
  [node-upstream-security.md](node-upstream-security.md). They are not hidden
  or counted as passing theme checks.
