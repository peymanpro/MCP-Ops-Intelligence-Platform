import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IncidentBriefOutput } from "../../../../servers/opscontext-mcp-server/src/application/schemas.js";
import { IncidentIntelligenceService } from "../src/incident-intelligence/incident-intelligence.service.js";

const evidenceId = "statuspage:incident:inc-1";
const brief = {
  serviceId: "payments-api",
  serviceName: "Payments API",
  window: { from: "2026-12-01T00:00:00.000Z", to: "2026-12-01T12:00:00.000Z", lookbackHours: 12 },
  dataCompleteness: "complete",
  sourceStatus: { statuspage: "available", github: "available", githubActions: "available" },
  workflowRuns: [],
  workflowRunsTotalCount: 0,
  evidence: [{
    evidenceId, source: "statuspage", kind: "incident", title: "Elevated latency",
    summary: "Reported impact: minor", eventAt: "2026-12-01T11:00:00.000Z",
    observedAt: "2026-12-01T12:00:00.000Z", url: "https://status.example.test/incidents/1", status: "investigating"
  }],
  signals: [{ kind: "active_incident_reported", evidenceIds: [evidenceId] }],
  interpretationBoundary: "temporal_context_only",
  limitations: ["Temporal proximity does not establish causation."],
  generatedAt: "2026-12-01T12:00:00.000Z"
} satisfies IncidentBriefOutput;

const validAnalysis = {
  assessment: "investigate",
  executiveSummary: "A provider-reported incident is currently under investigation.",
  findings: [{ severity: "medium", statement: "Statuspage reports elevated latency.", evidenceIds: [evidenceId] }],
  recommendedActions: [{ priority: "now", action: "Check current service metrics and the provider incident timeline.", rationaleEvidenceIds: [evidenceId] }],
  uncertainties: ["The available evidence does not establish customer impact."],
  confidence: "moderate"
};

function providerResponse(content: unknown, status = 200) {
  return new Response(JSON.stringify({
    choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content) } }]
  }), { status, headers: { "content-type": "application/json" } });
}

const originalEnv = {
  base: process.env.OPSCONTEXT_LLM_BASE_URL,
  model: process.env.OPSCONTEXT_LLM_MODEL,
  key: process.env.OPSCONTEXT_LLM_API_KEY,
  timeout: process.env.OPSCONTEXT_LLM_TIMEOUT_MS
};

beforeEach(() => {
  process.env.OPSCONTEXT_LLM_BASE_URL = "https://llm.example.test/v1/";
  process.env.OPSCONTEXT_LLM_MODEL = "test-model";
  process.env.OPSCONTEXT_LLM_API_KEY = "test-secret";
  delete process.env.OPSCONTEXT_LLM_TIMEOUT_MS;
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const [key, value] of Object.entries({
    OPSCONTEXT_LLM_BASE_URL: originalEnv.base,
    OPSCONTEXT_LLM_MODEL: originalEnv.model,
    OPSCONTEXT_LLM_API_KEY: originalEnv.key,
    OPSCONTEXT_LLM_TIMEOUT_MS: originalEnv.timeout
  })) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("IncidentIntelligenceService", () => {
  it("returns schema-validated analysis and sends provider credentials server-side", async () => {
    const fetchMock = vi.fn().mockResolvedValue(providerResponse(validAnalysis));
    vi.stubGlobal("fetch", fetchMock);
    const result = await new IncidentIntelligenceService().analyze(brief);
    expect(result).toEqual(validAnalysis);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://llm.example.test/v1/chat/completions");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer test-secret");
    expect(JSON.stringify(init.body)).not.toContain("test-secret");
  });

  it("rejects hallucinated evidence identifiers", async () => {
    const invalid = { ...validAnalysis, findings: [{ ...validAnalysis.findings[0], evidenceIds: ["made-up-id"] }] };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(providerResponse(invalid)));
    await expect(new IncidentIntelligenceService().analyze(brief)).rejects.toThrow("unknown evidence");
  });

  it("rejects structurally invalid model output", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(providerResponse({ assessment: "invented" })));
    await expect(new IncidentIntelligenceService().analyze(brief)).rejects.toThrow("schema");
  });

  it("fails closed when provider configuration is missing", async () => {
    delete process.env.OPSCONTEXT_LLM_BASE_URL;
    await expect(new IncidentIntelligenceService().analyze(brief)).rejects.toThrow("not configured");
  });

  it("maps provider timeouts to a service-unavailable error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("Timed out", "TimeoutError")));
    await expect(new IncidentIntelligenceService().analyze(brief)).rejects.toThrow("timed out");
  });

  it("rejects non-success provider responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("unavailable", { status: 503 })));
    await expect(new IncidentIntelligenceService().analyze(brief)).rejects.toThrow("HTTP 503");
  });
});
