import { McpServer } from "@modelcontextprotocol/server";

import type { OpsContextService } from "../application/ops-context-service.js";
import type { ServiceCatalog } from "../domain/service.js";
import { registerOpsContextPrompts } from "./register-prompts.js";
import { registerOpsContextResources } from "./register-resources.js";
import { registerOpsContextTools } from "./register-tools.js";

export interface OpsContextMcpServerOptions {
  readonly application: OpsContextService;
  readonly catalog: ServiceCatalog;
  readonly runbooksDirectory: string;
}

export function createOpsContextMcpServer(
  options: OpsContextMcpServerOptions
): McpServer {
  const server = new McpServer({
    name: "opscontext-mcp-server",
    version: "0.1.0",
    title: "OpsContext MCP Server",
    description:
      "Read-only, evidence-first operational incident context from public Statuspage and GitHub sources."
  });

  registerOpsContextTools(server, options.application);
  registerOpsContextResources(
    server,
    options.catalog,
    options.runbooksDirectory
  );
  registerOpsContextPrompts(server, options.catalog);

  return server;
}
