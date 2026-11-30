import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { serveStdio } from "@modelcontextprotocol/server/stdio";

import { createOpsContextRuntime } from "./runtime/ops-context-runtime.js";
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

  const runtime = await createOpsContextRuntime({
    configPath,
    runbooksDirectory
  });

  const handle = serveStdio(() =>
    createOpsContextMcpServer(runtime)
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
