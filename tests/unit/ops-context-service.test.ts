import { describe, expect, it } from "vitest";

import type { GitHubGateway, StatusPageGateway } from "../../src/application/ports.js";
import { OpsContextService } from "../../src/application/ops-context-service.js";
import type { ServiceHealthOutput } from "../../src/application/schemas.js";
import { createServiceRegistry } from "../../src/infrastructure/registry/service-registry.js";

const observedAt = "2026-11-30T12:00:00.000Z";

const catalog = createServiceRegistry({
  services: [
    {
      id: "payments-api",
      name: "Payments API",
      description: "Test service",
      statusPage: { baseUrl: "https://status.example.com" },
      github: { owner: "example-org", repo: "payments-api" },
      runbookPath: "payments-api.md"
    }
  ]
});

function healthFixture(): ServiceHealthOutput {
  return {
    serviceId: "payments-api",
    serviceName: "Payments API",
    overallIndicator: "major",
    components: [
      {
        id: "database",
        name: "Database",
        status: "partial_outage",
        updatedAt: observedAt
      }
    ],
    activeIncidents: [
      {
        id: "incident-1",
        name: "Elevated payment errors",
        status: "Investigating",
        impact: "major",
        createdAt: "2026-11-30T11:30:00.000Z",
        updatedAt: observedAt,
        url: "https://status.example.com/incidents/incident-1"
      }
    ],
    sourceState: "available",
    observedAt,
    limitations: []
  };
}

describe("OpsContextService", () => {
  it("preserves partial provider coverage and exposes evidence boundaries", async () => {
    const statusPage: StatusPageGateway = {
      getServiceHealth: async () => healthFixture()
    };
    const github: GitHubGateway = {
      getRecentChanges: async (_service, query) => ({
        changes: [
          {
            evidenceId: "github:commit:abc123",
            source: "github",
            kind: "commit",
            title: "Update payment validation",
            summary: null,
            eventAt: "2026-11-30T11:45:00.000Z",
            observedAt: query.observedAt,
            url: "https://github.com/example-org/payments-api/commit/abc123",
            status: null
          }
        ],
        sourceState: "partial",
        limitations: ["GitHub releases request failed (HttpRequestError)."]
      })
    };
    const application = new OpsContextService(
      catalog,
      statusPage,
      github,
      () => new Date(observedAt)
    );

    const result = await application.buildIncidentBrief("payments-api");

    expect(result.dataCompleteness).toBe("partial");
    expect(result.sourceStatus.github).toBe("partial");
    expect(result.evidence).toHaveLength(3);
    expect(result.signals.map((signal) => signal.kind)).toEqual([
      "active_incident_reported",
      "degraded_component",
      "repository_change"
    ]);
    expect(result.interpretationBoundary).toBe("temporal_context_only");
    expect(result.limitations).toContain(
      "Repository activity does not prove deployment."
    );
    expect(result.limitations).toContain(
      "Temporal proximity does not establish causation."
    );
  });

  it("returns an explicit unavailable status when a provider throws", async () => {
    const statusPage: StatusPageGateway = {
      getServiceHealth: async () => {
        throw new Error("Do not expose provider details");
      }
    };
    const github: GitHubGateway = {
      getRecentChanges: async () => ({
        changes: [],
        sourceState: "unavailable",
        limitations: []
      })
    };
    const application = new OpsContextService(
      catalog,
      statusPage,
      github,
      () => new Date(observedAt)
    );

    const result = await application.getServiceHealth("payments-api");

    expect(result.sourceState).toBe("unavailable");
    expect(result.overallIndicator).toBe("unknown");
    expect(result.limitations).toEqual([
      "Statuspage request failed (Error)."
    ]);
  });
});
