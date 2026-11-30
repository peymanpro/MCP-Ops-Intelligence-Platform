import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { afterEach, describe, expect, it } from "vitest";

import type { GitHubGateway, StatusPageGateway } from "../../src/application/ports.js";
import { OpsContextService } from "../../src/application/ops-context-service.js";
import type { ServiceHealthOutput } from "../../src/application/schemas.js";
import { createServiceRegistry } from "../../src/infrastructure/registry/service-registry.js";
import { createOpsContextMcpServer } from "../../src/mcp/server.js";

describe("OpsContext MCP protocol", () => {
  it("exposes tools, resources, and prompts to a real MCP client", async () => {
    const catalog = createServiceRegistry({
      services: [
        {
          id: "payments-api",
          name: "Payments API",
          description: "Payment processing",
          statusPage: { baseUrl: "https://status.example.com" },
          github: { owner: "example-org", repo: "payments-api" },
          runbookPath: "payments-api.md"
        }
      ]
    });

    const now = "2026-11-30T12:00:00.000Z";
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
      getRecentChanges: async () => ({
        changes: [],
        sourceState: "available",
        limitations: []
      })
    };

    const application = new OpsContextService(
      catalog,
      statusPage,
      github,
      () => new Date(now)
    );

    const runbooksDirectory = resolve(process.cwd(), "runbooks");
    await expect(
      readFile(resolve(runbooksDirectory, "payments-api.md"), "utf8")
    ).resolves.toContain("Investigation boundary");

    const server = createOpsContextMcpServer({
      application,
      catalog,
      runbooksDirectory
    });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    const client = new Client({
      name: "opscontext-protocol-test",
      version: "1.0.0"
    });

    await server.connect(serverTransport);
    await client.connect(clientTransport);

    try {
      const tools = await client.listTools();
      expect(tools.tools.map((tool) => tool.name).sort()).toEqual([
        "build_incident_brief",
        "get_recent_changes",
        "get_service_health"
      ]);

      const resources = await client.listResources();
      expect(resources.resources.map((resource) => resource.uri)).toContain(
        "opscontext://catalog/services"
      );
      expect(resources.resources.map((resource) => resource.uri)).toContain(
        "opscontext://runbooks/payments-api"
      );

      const prompts = await client.listPrompts();
      expect(prompts.prompts.map((prompt) => prompt.name)).toContain(
        "incident_triage"
      );

      const toolResult = await client.callTool({
        name: "get_service_health",
        arguments: { serviceId: "payments-api" }
      });
      expect(toolResult.isError).not.toBe(true);
      expect(toolResult.structuredContent).toMatchObject({
        serviceId: "payments-api",
        sourceState: "available"
      });

      const catalogResult = await client.readResource({
        uri: "opscontext://catalog/services"
      });
      expect(catalogResult.contents[0]).toMatchObject({
        mimeType: "application/json"
      });
      expect("text" in catalogResult.contents[0] ? catalogResult.contents[0].text : "")
        .toContain("Payments API");

      const runbookResult = await client.readResource({
        uri: "opscontext://runbooks/payments-api"
      });
      expect("text" in runbookResult.contents[0] ? runbookResult.contents[0].text : "")
        .toContain("Investigation boundary");

      const promptResult = await client.getPrompt({
        name: "incident_triage",
        arguments: { serviceId: "payments-api" }
      });
      expect(promptResult.messages[0]?.content).toMatchObject({
        type: "text"
      });
      expect(
        promptResult.messages[0]?.content.type === "text"
          ? promptResult.messages[0].content.text
          : ""
      ).toContain("Temporal proximity");
    } finally {
      await client.close();
      await server.close();
    }
  });
});
