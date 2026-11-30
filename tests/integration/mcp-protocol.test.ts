import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { describe, expect, it } from "vitest";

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
      }),
      getRecentWorkflowRuns: async () => ({
        workflowRuns: [
          {
            runId: 9,
            name: "CI",
            event: "push",
            status: "completed",
            conclusion: "success",
            headBranch: "main",
            headSha: "abc123",
            createdAt: now,
            updatedAt: now,
            url: "https://github.com/example-org/payments-api/actions/runs/9"
          }
        ],
        totalCount: 1,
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
        "get_recent_workflow_runs",
        "get_service_health"
      ]);

      const workflowResult = await client.callTool({
        name: "get_recent_workflow_runs",
        arguments: { serviceId: "payments-api" }
      });
      expect(workflowResult.isError).not.toBe(true);
      expect(workflowResult.structuredContent).toMatchObject({
        serviceId: "payments-api",
        totalCount: 1,
        workflowRuns: [{ runId: 9, conclusion: "success" }]
      });

      const briefResult = await client.callTool({
        name: "build_incident_brief",
        arguments: { serviceId: "payments-api" }
      });
      expect(briefResult.isError).not.toBe(true);
      expect(briefResult.structuredContent).toMatchObject({
        serviceId: "payments-api",
        dataCompleteness: "complete",
        sourceStatus: {
          statuspage: "available",
          github: "available",
          githubActions: "available"
        },
        workflowRunsTotalCount: 1,
        workflowRuns: [{ runId: 9, conclusion: "success" }],
        evidence: [
          expect.objectContaining({
            evidenceId: "github-actions:run:9",
            source: "github_actions",
            kind: "workflow_run",
            status: "success"
          })
        ],
        signals: [
          expect.objectContaining({
            kind: "workflow_run",
            evidenceIds: ["github-actions:run:9"]
          })
        ]
      });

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
      const catalogContent = catalogResult.contents.at(0);
      if (!catalogContent || !("text" in catalogContent)) {
        throw new Error("Service catalog did not return a text resource.");
      }
      expect(catalogContent.mimeType).toBe("application/json");
      expect(catalogContent.text).toContain("Payments API");

      const runbookResult = await client.readResource({
        uri: "opscontext://runbooks/payments-api"
      });
      const runbookContent = runbookResult.contents.at(0);
      if (!runbookContent || !("text" in runbookContent)) {
        throw new Error("Service runbook did not return a text resource.");
      }
      expect(runbookContent.text).toContain("Investigation boundary");

      const promptResult = await client.getPrompt({
        name: "incident_triage",
        arguments: { serviceId: "payments-api" }
      });
      const promptContent = promptResult.messages.at(0)?.content;
      expect(promptContent).toMatchObject({ type: "text" });
      expect(
        promptContent?.type === "text" ? promptContent.text.toLowerCase() : ""
      ).toContain("temporal proximity");
      expect(
        promptContent?.type === "text" ? promptContent.text : ""
      ).toContain("build_incident_brief");
    } finally {
      await client.close();
      await server.close();
    }
  });
});
