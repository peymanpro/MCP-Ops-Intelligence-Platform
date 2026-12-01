import { createServer } from "node:http";
import { once } from "node:events";
import { afterEach, describe, expect, it } from "vitest";
import { NestFactory } from "@nestjs/core";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { createOpsContextMcpServer } from "../../../servers/opscontext-mcp-server/src/mcp/server.js";
import { OpsContextService } from "../../../servers/opscontext-mcp-server/src/application/ops-context-service.js";
import { createServiceRegistry } from "../../../servers/opscontext-mcp-server/src/infrastructure/registry/service-registry.js";
import type { GitHubGateway, StatusPageGateway } from "../../../servers/opscontext-mcp-server/src/application/ports.js";
import type { ServiceHealthOutput } from "../../../servers/opscontext-mcp-server/src/application/schemas.js";
import { AppModule } from "../src/app.module.js";

describe("NestJS Host → MCP Server end-to-end", () => {
  const previous = {
    key: process.env.OPSCONTEXT_API_KEY,
    allowlist: process.env.OPSCONTEXT_TOOL_ALLOWLIST,
    endpoint: process.env.OPSCONTEXT_MCP_SERVER_URL,
    port: process.env.PORT
  };
  let close: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await close?.();
    close = undefined;
    for (const [key, value] of Object.entries({
      OPSCONTEXT_API_KEY: previous.key,
      OPSCONTEXT_TOOL_ALLOWLIST: previous.allowlist,
      OPSCONTEXT_MCP_SERVER_URL: previous.endpoint,
      PORT: previous.port
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("authenticates at the Host, discovers a real MCP tool, invokes it and returns evidence", async () => {
    const now = "2026-12-01T12:00:00.000Z";
    const registry = createServiceRegistry({ services: [{
      id: "payments-api",
      name: "Payments API",
      description: "Payment processing",
      statusPage: { baseUrl: "https://status.example.test" },
      github: { owner: "example", repo: "payments-api" },
      runbookPath: "payments-api.md"
    }] });
    const health: ServiceHealthOutput = {
      serviceId: "payments-api",
      serviceName: "Payments API",
      overallIndicator: "none",
      components: [],
      activeIncidents: [],
      sourceState: "available",
      observedAt: now,
      limitations: []
    };
    const statusPage: StatusPageGateway = { getServiceHealth: async () => health };
    const github: GitHubGateway = {
      getRecentChanges: async () => ({ changes: [], sourceState: "available", limitations: [] }),
      getRecentWorkflowRuns: async () => ({ workflowRuns: [], totalCount: 0, sourceState: "available", limitations: [] })
    };
    const application = new OpsContextService(registry, statusPage, github, () => new Date(now));
    const handler = createMcpHandler(
      () => createOpsContextMcpServer({ application, catalog: registry, runbooksDirectory: process.cwd() }),
      { legacy: "stateless" }
    );
    const mcpHttp = createServer(async (req, res) => {
      try {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(Buffer.from(chunk));
        const headers = new Headers();
        for (const [key, value] of Object.entries(req.headers)) {
          if (Array.isArray(value)) headers.set(key, value.join(", "));
          else if (value !== undefined) headers.set(key, value);
        }
        const response = await handler.fetch(new Request("http://localhost/mcp", {
          method: req.method ?? "GET",
          headers,
          ...(chunks.length ? { body: Buffer.concat(chunks) } : {})
        }));
        res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
        res.end(Buffer.from(await response.arrayBuffer()));
      } catch {
        res.writeHead(500).end();
      }
    });
    mcpHttp.listen(0, "127.0.0.1");
    await once(mcpHttp, "listening");
    const mcpAddress = mcpHttp.address();
    if (!mcpAddress || typeof mcpAddress === "string") throw new Error("MCP test server failed to bind");

    process.env.OPSCONTEXT_API_KEY = "integration-test-secret-".padEnd(40, "x");
    process.env.OPSCONTEXT_TOOL_ALLOWLIST = "get_service_health";
    process.env.OPSCONTEXT_MCP_SERVER_URL = `http://127.0.0.1:${mcpAddress.port}/mcp`;
    process.env.PORT = "3001";

    const host = await NestFactory.create(AppModule, { logger: ["error"] });
    await host.listen(0, "127.0.0.1");
    const hostAddress = host.getHttpServer().address() as { port: number };
    close = async () => {
      await host.close();
      await handler.close();
      mcpHttp.close();
      await once(mcpHttp, "close");
    };

    const base = `http://127.0.0.1:${hostAddress.port}`;
    const unauthorized = await fetch(`${base}/mcp/tools`);
    expect(unauthorized.status).toBe(401);

    const headers = { authorization: `Bearer ${process.env.OPSCONTEXT_API_KEY}` };
    const discovered = await fetch(`${base}/mcp/tools`, { headers });
    const discoveredBody = await discovered.text();
    expect(discovered.status, `Host tool discovery failed: ${discoveredBody}`).toBe(200);
    const tools = JSON.parse(discoveredBody) as { tools: Array<{ name: string }> };
    expect(tools.tools.map((tool) => tool.name)).toContain("get_service_health");

    const invoked = await fetch(`${base}/mcp/tools/get_service_health/call`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ arguments: { serviceId: "payments-api" } })
    });
    expect(invoked.status).toBe(201);
    const result = await invoked.json() as { structuredContent?: Record<string, unknown> };
    expect(result.structuredContent).toMatchObject({
      serviceId: "payments-api",
      sourceState: "available"
    });

    const denied = await fetch(`${base}/mcp/tools/delete_everything/call`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ arguments: {} })
    });
    expect(denied.status).toBe(403);
  });
});
