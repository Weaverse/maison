import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve as resolvePath } from "node:path";
import { finished } from "node:stream/promises";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

// Exercise Maison's Vite dev command, worker/SSR module graph and optimizer.
// Storefront rendering and the Studio connection require separate checks.

const WINDOWS_ATTEMPT_ENV = "MAISON_RUNTIME_ATTEMPT";
const WINDOWS_MAX_ATTEMPTS = 2;

// Windows hosted runners intermittently hang during MiniOxygen cold startup or
// lose the internal worker connection. A fresh process has proven reliable, so
// retry the complete bounded probe once rather than weakening its assertions.
if (process.platform === "win32" && !process.env[WINDOWS_ATTEMPT_ENV]) {
  let exitCode = 1;
  for (let attempt = 1; attempt <= WINDOWS_MAX_ATTEMPTS; attempt += 1) {
    console.log(
      `Windows dev runtime attempt ${attempt}/${WINDOWS_MAX_ATTEMPTS}`,
    );
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(import.meta.url)],
      {
        env: {
          ...process.env,
          [WINDOWS_ATTEMPT_ENV]: String(attempt),
        },
        stdio: "inherit",
      },
    );
    if (result.error) {
      throw result.error;
    }
    exitCode = result.status ?? 1;
    if (exitCode === 0) {
      break;
    }
    if (attempt < WINDOWS_MAX_ATTEMPTS) {
      console.warn("Windows dev runtime failed; restarting the probe once");
    }
  }
  process.exit(exitCode);
}

const STARTUP_TIMEOUT_MS = 120_000;
const HTTP_TIMEOUT_MS = 60_000;
const FIRST_SSR_REQUEST_TIMEOUT_MS = 120_000;
const READINESS_POLL_INTERVAL_MS = 1000;
const SHUTDOWN_GRACE_MS = 10_000;
const STOREFRONT_ENV_KEY =
  /(?:TOKEN|SECRET|PASSWORD|API[_-]?KEY)|^(?:SHOP_ID|PUBLIC_(?:STORE|STOREFRONT|CHECKOUT|CUSTOMER_ACCOUNT)|WEAVERSE_|JUDGEME_|KLAVIYO_|B2BRIDGE_|PRODUCT_CUSTOM_DATA_METAFIELD|METAOBJECT_COLORS_TYPE)/i;

// Start from an empty optimizer cache so the deps/deps_ssr checks prove this
// run produced them. It is only a cache; Vite rebuilds it on the next start.
await rm(join("node_modules", ".vite"), { recursive: true, force: true });

const credentialFreeEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !STOREFRONT_ENV_KEY.test(key)),
);

const listener = createServer();
listener.listen(0, "127.0.0.1");
await once(listener, "listening");
const { port } = listener.address();
await new Promise((closeListener) => listener.close(closeListener));

const logDirectory = await mkdtemp(join(tmpdir(), "maison-dev-runtime-"));
const logPath = join(logDirectory, "dev.raw.log");
const diagnosticsPath =
  process.env.MAISON_RUNTIME_LOG || join(logDirectory, "dev.log");
const envPath = join(logDirectory, "empty.env");
await writeFile(envPath, "", { mode: 0o600 });
const log = createWriteStream(logPath, { mode: 0o600 });
const child = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--config",
    resolvePath("scripts/runtime-vite.config.ts"),
    "--port",
    String(port),
    "--strictPort",
  ],
  {
    detached: process.platform !== "win32",
    env: { ...credentialFreeEnv, MAISON_RUNTIME_ENV_DIR: logDirectory },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
child.stdout.pipe(log, { end: false });
child.stderr.pipe(log, { end: false });
let spawnError;
child.on("error", (error) => {
  spawnError = error;
});

async function stopDevServer(devProcess) {
  if (
    !devProcess.pid ||
    devProcess.exitCode !== null ||
    devProcess.signalCode !== null
  ) {
    return;
  }
  const closed = once(devProcess, "close");
  if (process.platform === "win32") {
    const stop = spawn("taskkill", [
      "/pid",
      String(devProcess.pid),
      "/T",
      "/F",
    ]);
    await once(stop, "close");
    // taskkill can exit before the child's piped output has finished draining.
    await closed;
    return;
  }
  try {
    process.kill(-devProcess.pid, "SIGTERM");
  } catch (error) {
    if (error.code !== "ESRCH") {
      throw error;
    }
  }
  const result = await Promise.race([
    closed,
    setTimeout(SHUTDOWN_GRACE_MS, "timeout", { ref: false }),
  ]);
  if (result === "timeout") {
    process.kill(-devProcess.pid, "SIGKILL");
  }
  await closed;
}

/** Redact env-sourced secrets and strip query strings from saved diagnostics. */
async function writeSanitizedDiagnostics(sourceLogPath, outputDiagnosticsPath) {
  const secretKey = /token|secret|password|api[_-]?key/i;
  const secrets = Object.entries(process.env)
    .filter(([key, value]) => secretKey.test(key) && value)
    .map(([, value]) => value);
  const localEnv = await readFile(".env", "utf8").catch(() => "");
  for (const [key, value] of Object.entries(parseEnv(localEnv))) {
    if (secretKey.test(key) && value) {
      secrets.push(value);
    }
  }
  let diagnostics = await readFile(sourceLogPath, "utf8");
  for (const secret of secrets.sort((a, b) => b.length - a.length)) {
    diagnostics = diagnostics.replaceAll(secret, "[REDACTED]");
  }
  diagnostics = diagnostics.replace(
    /https?:\/\/[^\s"'<>]+/g,
    (url) => url.split("?")[0],
  );
  await mkdir(dirname(outputDiagnosticsPath), { recursive: true });
  await writeFile(outputDiagnosticsPath, diagnostics, { mode: 0o600 });
}

async function fetchRuntimeStage(stage, url, timeout) {
  console.log(`Runtime stage: ${stage}`);
  try {
    return await fetch(url, { signal: AbortSignal.timeout(timeout) });
  } catch (cause) {
    throw new Error(`Runtime stage failed: ${stage}`, { cause });
  }
}

try {
  const base = `http://localhost:${port}`;
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  let ready = false;
  while (Date.now() < deadline) {
    if (spawnError) {
      throw spawnError;
    }
    assert.equal(child.exitCode, null, "Vite dev exited before readiness");
    assert.equal(child.signalCode, null, "Vite dev stopped before readiness");
    try {
      const response = await fetch(`${base}/@vite/client`, {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok && (await response.text()).includes("createHotContext")) {
        ready = true;
        break;
      }
    } catch {
      // The listener is not ready yet; retry within the bounded startup window.
    }
    await setTimeout(READINESS_POLL_INTERVAL_MS);
  }
  assert.ok(ready, "Vite dev did not serve the Vite client within 120s");

  const entry = await fetchRuntimeStage(
    "client entry transform",
    `${base}/app/entry.client.tsx`,
    HTTP_TIMEOUT_MS,
  );
  assert.equal(entry.status, 200, "Client entry failed to transform");
  const code = await entry.text();
  assert.match(
    code,
    /hydrateRoot/,
    "Client entry did not contain the app bootstrap",
  );
  const optimizedImport = code.match(/["']([^"']*\/\.vite\/deps\/[^"']+)["']/);
  assert.ok(
    optimizedImport,
    "Client entry did not reference optimized dependencies",
  );
  const dependency = await fetchRuntimeStage(
    "optimized client dependency",
    new URL(optimizedImport[1], base),
    HTTP_TIMEOUT_MS,
  );
  assert.equal(dependency.status, 200, "Optimized dependency failed to load");
  await dependency.arrayBuffer();

  // The first request compiles the full SSR graph, including on slower hosts.
  // scripts/fixtures/runtime-worker.ts answers 200 only when the real
  // server.ts stopped at its own SESSION_SECRET guard in
  // app/.server/context.ts; any other failure throws and fails this stage.
  const worker = await fetchRuntimeStage(
    "Oxygen worker/SSR entry",
    `${base}/__maison_runtime_probe`,
    FIRST_SSR_REQUEST_TIMEOUT_MS,
  );
  assert.equal(worker.status, 200, "Oxygen worker/SSR entry failed to execute");
  assert.deepEqual(await worker.json(), {
    serverConfigurationGuard: true,
    html: "<p>Maison runtime check</p>",
  });

  // The optimizer cache was emptied before start, so these prove this run
  // produced both the client and the SSR dependency bundles.
  for (const directory of ["deps", "deps_ssr"]) {
    assert.ok(
      existsSync(join("node_modules", ".vite", directory)),
      `node_modules/.vite/${directory} was not created`,
    );
  }
  console.log(
    `${process.version}: Vite dev, worker/SSR guard, client transform and optimizer passed`,
  );
} catch (error) {
  console.error(`Dev runtime check failed. Diagnostics: ${diagnosticsPath}`);
  throw error;
} finally {
  await stopDevServer(child);
  log.end();
  await finished(log);
  await writeSanitizedDiagnostics(logPath, diagnosticsPath);
}
