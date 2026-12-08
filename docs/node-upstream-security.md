# Published MiniOxygen security comparison

The candidate's committed lockfile installs published
`@shopify/mini-oxygen@4.3.0`. The manual black-box diagnostics in
`tests/mini-oxygen-security.unit.test.mjs` were adapted from
[Naturelle's retained checks](https://github.com/Weaverse/naturelle/blob/main/tests/mini-oxygen-security.unit.test.mjs).
They import the installed package. They are intentionally outside Maison's
routine unit suite and Node compatibility workflow, as in Naturelle.

On macOS arm64 with Node 24.19.0, the manual command below exited nonzero:

```sh
node --test tests/mini-oxygen-security.unit.test.mjs
```

| Check | Observed on 4.3.0 | Impact and ownership |
| --- | --- | --- |
| Public asset preflight does not opt into credentials | `Access-Control-Allow-Origin` reflected `https://untrusted.example`, rather than `*` | Published MiniOxygen behavior; Shopify upstream owns a durable fix. |
| Asset symlinks remain inside the configured root | An external symlink returned HTTP 200 instead of 404 | A local asset server can expose a file outside its configured root. |
| HTTP failures keep stack and paths out of responses | HTTP 500 body contained a stack and local path instead of a generic message | Development-server error details can reach the requester. |

The ordinary public asset and internal symlink checks passed. The three failed
assertions remain unchanged for revalidation against later upstream releases.
This comparison does not claim the production Oxygen or Cloudflare runtimes
share these MiniOxygen behaviors. Do not restore a fork or patch installed
third-party files to make the diagnostics pass.
