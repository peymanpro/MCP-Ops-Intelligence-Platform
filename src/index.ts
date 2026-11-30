import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { serveStdio } from "@modelcontextprotocol/server/stdio";

import { OpsContextService } from "./application/ops-context-service.js";
import { TtlCache } from "./infrastructure/cache/ttl-cache.js";
import { GitHubAdapter } from "./infrastructure/github/github-adapter.js";
import { JsonHttpClient } from "./infrastructure/http/json-http-client.js";
import { loadServiceRegistry } from "./infrastructure/registry/service-registry.js";
import { StatusPageAdapter } from "./infrastructure/statuspage/statuspage-adapter.js";
import { createOpsContextMcpServer } from "./mcp/server.js";

async function main(): Promise<void> {
  const runtimeDirectory = dirname(fileURLToPath(import.meta.url));
  const projectRoot = resolve(runtimeDirectory, "..");

  const configPath = resolve(
    process.env.OPSCONTEXT_CONFIG_PATH ??
      join(projectRoot, "config", "services.json")
  );
  const runbooksDirectory = resolve(
    process.env.OPSCONTEXT_RUNBOOKS_PATH ??
      join(projectRoot, "runbooks")
  );

  const catalog = await loadServiceRegistry(configPath);
  const http = new JsonHttpClient({
    timeoutMs: 5_000,
    maxAttempts: 2,
    maxRetryDelayMs: 2_000
  });
  const cache = new TtlCache();

  const application = new OpsContextService(
    catalog,
    new StatusPageAdapter(http, cache),
    new GitHubAdapter(http, cache)
  );

  const handle = serveStdio(() =>
    createOpsContextMcpServer({
      application,
      catalog,
      runbooksDirectory
    })
  );

  process.once("SIGINT", () => {
    void handle.close();
  });
  process.once("SIGTERM", () => {
    void handle.close();
  });
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown startup error";
  console.error("[OpsContext] " + message);
  process.exitCode = 1;
});
