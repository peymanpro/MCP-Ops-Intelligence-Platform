import { describe, expect, it } from "vitest";

import {
  createMcpHandler,
  hostHeaderValidationResponse,
  originValidationResponse
} from "@modelcontextprotocol/server";

import { OpsContextService } from "../../src/application/ops-context-service.js";
import type {
  GitHubGateway,
  StatusPageGateway
} from "../../src/application/ports.js";
import type { ServiceHealthOutput } from "../../src/application/schemas.js";
import { createServiceRegistry } from "../../src/infrastructure/registry/service-registry.js";
import { createOpsContextMcpServer } from "../../src/mcp/server.js";

const HOST = "opscontext.example.test";
const PROTOCOL_VERSION = "2025-11-25";

function createTestHandler() {
  const catalog = createServiceRegistry({
    services: [
      {
        id: "github-platform",
        name: "GitHub Platform",
        description: "Public platform status and repository activity.",
        statusPage: { baseUrl: "https://status.example.test" },
        github: { owner: "example", repo: "platform" },
        runbookPath: "github-platform.md"
      }
    ]
  });

  const now = "2026-11-30T12:00:00.000Z";
  const health: ServiceHealthOutput = {
    serviceId: "github-platform",
    serviceName: "GitHub Platform",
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
      workflowRuns: [],
      totalCount: 0,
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

  return createMcpHandler(
    () =>
      createOpsContextMcpServer({
        application,
        catalog,
        runbooksDirectory: "runbooks"
      }),
    { legacy: "stateless" }
  );
}

function parseResponseBody(body: string, id?: number): unknown {
  const trimmed = body.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith("{")) {
    return JSON.parse(trimmed) as unknown;
  }

  const data = trimmed
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);

  for (const item of data) {
    const parsed = JSON.parse(item) as { id?: number };
    if (id === undefined || parsed.id === id) return parsed;
  }

  throw new Error("MCP response did not contain the expected JSON-RPC message.");
}

async function send(
  handler: ReturnType<typeof createMcpHandler>,
  method: string,
  params: Record<string, unknown> = {},
  options: { id?: number; protocolVersion?: string } = {}
): Promise<{ response: Response; message: unknown }> {
  const headers = new Headers({
    host: HOST,
    origin: "https://" + HOST,
    "content-type": "application/json",
    accept: "application/json, text/event-stream"
  });
  if (options.protocolVersion) {
    headers.set("mcp-protocol-version", options.protocolVersion);
  }

  const payload =
    options.id === undefined
      ? { jsonrpc: "2.0", method, params }
      : { jsonrpc: "2.0", id: options.id, method, params };

  const request = new Request("https://" + HOST + "/api/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify(payload)
  });

  const rejected =
    hostHeaderValidationResponse(request, [HOST]) ??
    originValidationResponse(request, [HOST]);
  const response = rejected ?? (await handler.fetch(request));
  const body = await response.text();

  return {
    response,
    message: options.id === undefined ? undefined : parseResponseBody(body, options.id)
  };
}

describe("remote MCP HTTP handler", () => {
  it("serves the existing MCP capabilities over stateless HTTP", async () => {
    const handler = createTestHandler();

    try {
      const initialized = await send(handler, "initialize", {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: "opscontext-http-test", version: "1.0.0" }
      }, { id: 1 });

      expect(initialized.response.status).toBe(200);
      expect(initialized.message).toMatchObject({
        jsonrpc: "2.0",
        id: 1,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          serverInfo: { name: "opscontext-mcp-server" }
        }
      });

      const notification = await send(
        handler,
        "notifications/initialized",
        {},
        { protocolVersion: PROTOCOL_VERSION }
      );
      expect([200, 202]).toContain(notification.response.status);

      const listed = await send(
        handler,
        "tools/list",
        {},
        { id: 2, protocolVersion: PROTOCOL_VERSION }
      );
      const listMessage = listed.message as {
        result: { tools: Array<{ name: string }> };
      };
      expect(listed.response.status).toBe(200);
      expect(listMessage.result.tools.map((tool) => tool.name).sort()).toEqual([
        "build_incident_brief",
        "get_recent_changes",
        "get_recent_workflow_runs",
        "get_service_health"
      ]);

      const called = await send(
        handler,
        "tools/call",
        {
          name: "get_service_health",
          arguments: { serviceId: "github-platform" }
        },
        { id: 3, protocolVersion: PROTOCOL_VERSION }
      );
      expect(called.response.status).toBe(200);
      expect(called.message).toMatchObject({
        jsonrpc: "2.0",
        id: 3,
        result: {
          structuredContent: {
            serviceId: "github-platform",
            sourceState: "available"
          }
        }
      });
    } finally {
      await handler.close();
    }
  });

  it("rejects untrusted Host and Origin headers", () => {
    const badHost = new Request("https://" + HOST + "/api/mcp", {
      headers: { host: "attacker.example" }
    });
    const badOrigin = new Request("https://" + HOST + "/api/mcp", {
      headers: {
        host: HOST,
        origin: "https://attacker.example"
      }
    });

    expect(hostHeaderValidationResponse(badHost, [HOST])?.status).toBe(403);
    expect(originValidationResponse(badOrigin, [HOST])?.status).toBe(403);
  });
});
