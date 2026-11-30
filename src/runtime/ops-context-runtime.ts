import { resolve } from "node:path";

import { OpsContextService } from "../application/ops-context-service.js";
import { TtlCache } from "../infrastructure/cache/ttl-cache.js";
import { GitHubAdapter } from "../infrastructure/github/github-adapter.js";
import { JsonHttpClient } from "../infrastructure/http/json-http-client.js";
import { loadServiceRegistry } from "../infrastructure/registry/service-registry.js";
import { StatusPageAdapter } from "../infrastructure/statuspage/statuspage-adapter.js";

export interface OpsContextRuntimeOptions {
  readonly configPath: string;
  readonly runbooksDirectory: string;
}

export interface OpsContextRuntime {
  readonly application: OpsContextService;
  readonly catalog: Awaited<ReturnType<typeof loadServiceRegistry>>;
  readonly runbooksDirectory: string;
}

/**
 * Compose the transport-independent application once for a runtime instance.
 * The HTTP transport keeps this promise at module scope so Vercel warm
 * instances can reuse provider caches without storing MCP session state.
 */
export async function createOpsContextRuntime(
  options: OpsContextRuntimeOptions
): Promise<OpsContextRuntime> {
  const catalog = await loadServiceRegistry(options.configPath);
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

  return {
    application,
    catalog,
    runbooksDirectory: resolve(options.runbooksDirectory)
  };
}
