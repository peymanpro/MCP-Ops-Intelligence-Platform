import { createServer } from "node:http";
import { once } from "node:events";
import { afterEach, describe, expect, it } from "vitest";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { OpsContextService } from "../../src/application/ops-context-service.js";
import type { GitHubGateway, StatusPageGateway } from "../../src/application/ports.js";
import type { ServiceHealthOutput } from "../../src/application/schemas.js";
import { createServiceRegistry } from "../../src/infrastructure/registry/service-registry.js";
import { createOpsContextMcpServer } from "../../src/mcp/server.js";

describe("Host MCP client → OpsContext HTTP server", () => {
  let closeServer: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await closeServer?.();
    closeServer = undefined;
  });

  it("connects over stateless Streamable HTTP, discovers tools, invokes a tool, and closes cleanly", async () => {
    const catalog = createServiceRegistry({
      services: [{
        id: "payments-api",
        name: "Payments API",
        description: "Payment processing",
        statusPage: { baseUrl: "https://status.example.test" },
        github: { owner: "example", repo: "payments-api" },
        runbookPath: "payments-api.md"
      }]
    });
    const now = "2026-12-01T12:00:00.000Z";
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
    const statusPage: StatusPageGateway = {
      getServiceHealth: async () => health
    };
    const github: GitHubGateway = {
      getRecentChanges: async () => ({ changes: [], sourceState: "available", limitations: [] }),
      getRecentWorkflowRuns: async () => ({
        workflowRuns: [],
        totalCount: 0,
        sourceState: "available",
        limitations: []
      })
    };
    const application = new OpsContextService(catalog, statusPage, github, () => new Date(now));
    const handler = createMcpHandler(
      () => createOpsContextMcpServer({ application, catalog, runbooksDirectory: process.cwd() }),
      { legacy: "stateless" }
    );

    const httpServer = createServer(async (incoming, outgoing) => {
      try {
        const chunks: Buffer[] = [];
        for await (const chunk of incoming) chunks.push(Buffer.from(chunk));
        const body = chunks.length ? Buffer.concat(chunks).toString("utf8") : undefined;
        const headers = new Headers();
        for (const [key, value] of Object.entries(incoming.headers)) {
          if (Array.isArray(value)) headers.set(key, value.join(", "));
          else if (value !== undefined) headers.set(key, value);
        }
        const request = new Request(`http://127.0.0.1:${(httpServer.address() as { port: number }).port}${incoming.url ?? "/"}`, {
          method: incoming.method ?? "GET",
          headers,
          ...(body === undefined ? {} : { body })
        });
        const response = await handler.fetch(request);
        outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
        outgoing.end(Buffer.from(await response.arrayBuffer()));
      } catch {
        outgoing.writeHead(500);
        outgoing.end();
      }
    });

    httpServer.listen(0, "127.0.0.1");
    await once(httpServer, "listening");
    closeServer = async () => {
      await handler.close();
      httpServer.close();
      await once(httpServer, "close");
    };

    const address = httpServer.address();
    if (!address || typeof address === "string") throw new Error("HTTP test server did not bind a TCP port");

    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${address.port}/mcp`));
    const client = new Client({ name: "opscontext-host-integration-test", version: "1.0.0" });
    await client.connect(transport);

    try {
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name)).toContain("get_service_health");

      const result = await client.callTool({
        name: "get_service_health",
        arguments: { serviceId: "payments-api" }
      });
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({
        serviceId: "payments-api",
        sourceState: "available"
      });

      // A second exchange verifies that the same client remains usable
      // without relying on server-side session affinity.
      const repeated = await client.listTools();
      expect(repeated.tools).toHaveLength(4);
    } finally {
      await transport.terminateSession().catch(() => undefined);
      await client.close();
    }
  });
});
