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

function successfulWorkflowRun() {
  return {
    runId: 7,
    name: "CI",
    event: "push",
    status: "completed",
    conclusion: "success",
    headBranch: "main",
    headSha: "abc123",
    createdAt: "2026-11-30T11:50:00.000Z",
    updatedAt: observedAt,
    url: "https://github.com/example-org/payments-api/actions/runs/7"
  } as const;
}

describe("OpsContextService", () => {
  it("combines Statuspage, repository, and workflow evidence in one incident brief", async () => {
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
      }),
      getRecentWorkflowRuns: async () => ({
        workflowRuns: [
          {
            ...successfulWorkflowRun(),
            conclusion: "failure"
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
      () => new Date(observedAt)
    );

    const result = await application.buildIncidentBrief("payments-api");

    expect(result.dataCompleteness).toBe("partial");
    expect(result.sourceStatus).toEqual({
      statuspage: "available",
      github: "partial",
      githubActions: "available"
    });
    expect(result.workflowRunsTotalCount).toBe(1);
    expect(result.workflowRuns).toMatchObject([
      { runId: 7, status: "completed", conclusion: "failure" }
    ]);
    expect(result.evidence).toHaveLength(4);
    expect(result.evidence).toContainEqual(
      expect.objectContaining({
        evidenceId: "github-actions:run:7",
        source: "github_actions",
        kind: "workflow_run",
        title: "CI",
        status: "failure",
        eventAt: "2026-11-30T11:50:00.000Z",
        observedAt
      })
    );
    expect(result.signals.map((signal) => signal.kind)).toEqual([
      "active_incident_reported",
      "degraded_component",
      "repository_change",
      "workflow_run"
    ]);
    expect(result.signals.at(-1)?.evidenceIds).toEqual([
      "github-actions:run:7"
    ]);
    expect(result.interpretationBoundary).toBe("temporal_context_only");
    expect(result.limitations).toContain(
      "Repository activity does not prove deployment."
    );
    expect(result.limitations).toContain(
      "CI workflow results do not prove deployment or production impact."
    );
    expect(result.limitations).toContain(
      "Temporal proximity does not establish causation."
    );
  });

  it("marks the brief partial when GitHub Actions is unavailable", async () => {
    const statusPage: StatusPageGateway = {
      getServiceHealth: async () => healthFixture()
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
        sourceState: "unavailable",
        limitations: [
          "GitHub Actions workflow runs request failed (HTTP 403)."
        ]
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
    expect(result.sourceStatus.githubActions).toBe("unavailable");
    expect(result.workflowRuns).toEqual([]);
    expect(result.workflowRunsTotalCount).toBe(0);
    expect(result.limitations).toContain(
      "GitHub Actions workflow runs request failed (HTTP 403)."
    );
  });

  it("returns an explicit unavailable status when the Statuspage provider throws", async () => {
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
      }),
      getRecentWorkflowRuns: async () => ({
        workflowRuns: [],
        totalCount: 0,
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

  it("returns recent workflow runs with source status and generated time", async () => {
    const statusPage: StatusPageGateway = {
      getServiceHealth: async () => healthFixture()
    };
    const github: GitHubGateway = {
      getRecentChanges: async () => ({
        changes: [],
        sourceState: "available",
        limitations: []
      }),
      getRecentWorkflowRuns: async () => ({
        workflowRuns: [successfulWorkflowRun()],
        totalCount: 1,
        sourceState: "available",
        limitations: []
      })
    };
    const application = new OpsContextService(
      catalog,
      statusPage,
      github,
      () => new Date(observedAt)
    );

    const result = await application.getRecentWorkflowRuns("payments-api");

    expect(result).toMatchObject({
      serviceId: "payments-api",
      range: {
        from: "2026-11-29T12:00:00.000Z",
        to: observedAt
      },
      totalCount: 1,
      sourceState: "available",
      generatedAt: observedAt,
      workflowRuns: [{ runId: 7, conclusion: "success" }]
    });
  });
});
