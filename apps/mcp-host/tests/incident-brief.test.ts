import { describe, expect, it, vi } from "vitest";
import { BadRequestException } from "@nestjs/common";
import { AppController } from "../src/app.controller.js";
import type { McpService } from "../src/mcp.service.js";
import type { IncidentIntelligenceService } from "../src/incident-intelligence/incident-intelligence.service.js";

const brief = {
  serviceId: "payments-api",
  serviceName: "Payments API",
  window: {
    from: "2026-12-01T00:00:00.000Z",
    to: "2026-12-01T12:00:00.000Z",
    lookbackHours: 12
  },
  dataCompleteness: "complete",
  sourceStatus: {
    statuspage: "available",
    github: "available",
    githubActions: "available"
  },
  workflowRuns: [],
  workflowRunsTotalCount: 0,
  evidence: [],
  signals: [],
  interpretationBoundary: "temporal_context_only",
  limitations: [],
  generatedAt: "2026-12-01T12:00:00.000Z"
};

describe("Host evidence-only incident brief endpoint", () => {
  it("returns validated MCP evidence without requiring an LLM provider", async () => {
    const callTool = vi.fn().mockResolvedValue({ isError: false, structuredContent: brief });
    const analyze = vi.fn();
    const controller = new AppController(
      { callTool } as unknown as McpService,
      { analyze } as unknown as IncidentIntelligenceService
    );

    const result = await controller.getIncidentBrief({ serviceId: "payments-api", lookbackHours: 12 });

    expect(result).toEqual({ brief });
    expect(callTool).toHaveBeenCalledWith("build_incident_brief", {
      serviceId: "payments-api",
      lookbackHours: 12
    });
    expect(analyze).not.toHaveBeenCalled();
  });

  it("rejects malformed service identifiers before calling MCP", async () => {
    const callTool = vi.fn();
    const controller = new AppController(
      { callTool } as unknown as McpService,
      { analyze: vi.fn() } as unknown as IncidentIntelligenceService
    );

    await expect(controller.getIncidentBrief({ serviceId: "../secrets" }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(callTool).not.toHaveBeenCalled();
  });

  it("fails closed when the MCP server returns malformed evidence", async () => {
    const controller = new AppController(
      { callTool: vi.fn().mockResolvedValue({ isError: false, structuredContent: { serviceId: "payments-api" } }) } as unknown as McpService,
      { analyze: vi.fn() } as unknown as IncidentIntelligenceService
    );

    await expect(controller.getIncidentBrief({ serviceId: "payments-api" }))
      .rejects.toThrow("invalid incident brief");
  });
});