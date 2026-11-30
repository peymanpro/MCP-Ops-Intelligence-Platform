import type { Evidence } from "../domain/evidence.js";
import type { DataCompleteness, ProviderState } from "../domain/provider-state.js";
import type { ServiceCatalog, ServiceDefinition } from "../domain/service.js";
import type {
  GitHubChangesResult,
  GitHubGateway,
  GitHubWorkflowRunsResult,
  StatusPageGateway
} from "./ports.js";
import type {
  EvidenceDto,
  IncidentBriefOutput,
  RecentChangesOutput,
  RecentWorkflowRunsOutput,
  ServiceHealthOutput
} from "./schemas.js";
import {
  IncidentBriefOutputSchema,
  RecentChangesOutputSchema,
  RecentWorkflowRunsOutputSchema,
  ServiceHealthOutputSchema
} from "./schemas.js";

const CAUSALITY_LIMITATIONS = [
  "Repository activity does not prove deployment.",
  "CI workflow results do not prove deployment or production impact.",
  "Temporal proximity does not establish causation."
] as const;

export class ServiceNotFoundError extends Error {
  constructor(serviceId: string) {
    super("Service " + serviceId + " is not present in the service registry.");
    this.name = "ServiceNotFoundError";
  }
}

function errorType(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

function providerFailure(provider: string, error: unknown): string {
  return provider + " request failed (" + errorType(error) + ").";
}

function calculateWindow(lookbackHours: number, now: Date) {
  const to = now.toISOString();
  const from = new Date(
    now.getTime() - lookbackHours * 60 * 60 * 1000
  ).toISOString();

  return { from, to };
}

function completeness(
  statuspage: ProviderState,
  github: ProviderState,
  githubActions: ProviderState
): DataCompleteness {
  const states = [statuspage, github, githubActions];

  if (states.every((state) => state === "unavailable")) {
    return "unavailable";
  }

  if (states.every((state) => state === "available")) {
    return "complete";
  }

  return "partial";
}

function toStatusPageEvidence(
  service: ServiceDefinition,
  health: ServiceHealthOutput
): EvidenceDto[] {
  const componentEvidence: EvidenceDto[] = health.components.map(
    (component) => ({
      evidenceId: "statuspage:component:" + component.id,
      source: "statuspage",
      kind: "component",
      title: component.name,
      summary: "Reported component status: " + component.status,
      eventAt: component.updatedAt,
      observedAt: health.observedAt,
      url: service.statusPage.baseUrl,
      status: component.status
    })
  );

  const incidentEvidence: EvidenceDto[] = health.activeIncidents.map(
    (incident) => ({
      evidenceId: "statuspage:incident:" + incident.id,
      source: "statuspage",
      kind: "incident",
      title: incident.name,
      summary: "Reported impact: " + (incident.impact ?? "not specified"),
      eventAt: incident.createdAt,
      observedAt: health.observedAt,
      url: incident.url,
      status: incident.status
    })
  );

  return [...incidentEvidence, ...componentEvidence];
}

function toWorkflowRunEvidence(
  workflowRuns: RecentWorkflowRunsOutput["workflowRuns"],
  observedAt: string
): Evidence[] {
  return workflowRuns.map((run) => ({
    evidenceId: "github-actions:run:" + run.runId,
    source: "github_actions",
    kind: "workflow_run",
    title: run.name,
    summary: [
      "Event: " + run.event,
      "Branch: " + (run.headBranch ?? "unknown"),
      "Conclusion: " + (run.conclusion ?? "not completed"),
      "Commit: " + run.headSha
    ].join("; "),
    eventAt: run.createdAt,
    observedAt,
    url: run.url,
    status: run.conclusion ?? run.status
  }));
}

function sortEvidence(items: readonly Evidence[]): EvidenceDto[] {
  return [...items]
    .sort((left, right) => {
      if (left.eventAt === null && right.eventAt === null) return 0;
      if (left.eventAt === null) return 1;
      if (right.eventAt === null) return -1;
      return Date.parse(right.eventAt) - Date.parse(left.eventAt);
    })
    .map((item) => ({
      evidenceId: item.evidenceId,
      source: item.source,
      kind: item.kind,
      title: item.title,
      summary: item.summary,
      eventAt: item.eventAt,
      observedAt: item.observedAt,
      url: item.url,
      status: item.status
    }));
}

export class OpsContextService {
  constructor(
    private readonly catalog: ServiceCatalog,
    private readonly statusPage: StatusPageGateway,
    private readonly github: GitHubGateway,
    private readonly clock: () => Date = () => new Date()
  ) {}

  private requireService(serviceId: string): ServiceDefinition {
    const service = this.catalog.getById(serviceId);
    if (!service) throw new ServiceNotFoundError(serviceId);
    return service;
  }

  private async collectHealth(
    service: ServiceDefinition,
    observedAt: string
  ): Promise<ServiceHealthOutput> {
    try {
      return ServiceHealthOutputSchema.parse(
        await this.statusPage.getServiceHealth(service, observedAt)
      );
    } catch (error) {
      return {
        serviceId: service.id,
        serviceName: service.name,
        overallIndicator: "unknown",
        components: [],
        activeIncidents: [],
        sourceState: "unavailable",
        observedAt,
        limitations: [providerFailure("Statuspage", error)]
      };
    }
  }

  private async collectChanges(
    service: ServiceDefinition,
    query: {
      from: string;
      to: string;
      limit: number;
      observedAt: string;
    }
  ): Promise<GitHubChangesResult> {
    try {
      return await this.github.getRecentChanges(service, query);
    } catch (error) {
      return {
        changes: [],
        sourceState: "unavailable",
        limitations: [providerFailure("GitHub", error)]
      };
    }
  }

  private async collectWorkflowRuns(
    service: ServiceDefinition,
    query: {
      from: string;
      to: string;
      limit: number;
    }
  ): Promise<GitHubWorkflowRunsResult> {
    try {
      return await this.github.getRecentWorkflowRuns(service, query);
    } catch (error) {
      return {
        workflowRuns: [],
        totalCount: 0,
        sourceState: "unavailable",
        limitations: [providerFailure("GitHub Actions", error)]
      };
    }
  }

  async getServiceHealth(serviceId: string): Promise<ServiceHealthOutput> {
    const service = this.requireService(serviceId);
    const observedAt = this.clock().toISOString();
    return this.collectHealth(service, observedAt);
  }

  async getRecentChanges(
    serviceId: string,
    lookbackHours = 24,
    limit = 10
  ): Promise<RecentChangesOutput> {
    const service = this.requireService(serviceId);
    const now = this.clock();
    const range = calculateWindow(lookbackHours, now);
    const result = await this.collectChanges(service, {
      ...range,
      limit,
      observedAt: now.toISOString()
    });

    return RecentChangesOutputSchema.parse({
      serviceId: service.id,
      range,
      changes: sortEvidence(result.changes),
      sourceState: result.sourceState,
      generatedAt: now.toISOString(),
      limitations: [...result.limitations]
    });
  }

  async getRecentWorkflowRuns(
    serviceId: string,
    lookbackHours = 24,
    limit = 10
  ): Promise<RecentWorkflowRunsOutput> {
    const service = this.requireService(serviceId);
    const now = this.clock();
    const range = calculateWindow(lookbackHours, now);
    const result = await this.collectWorkflowRuns(service, {
      ...range,
      limit
    });

    return RecentWorkflowRunsOutputSchema.parse({
      serviceId: service.id,
      range,
      workflowRuns: [...result.workflowRuns],
      totalCount: result.totalCount,
      sourceState: result.sourceState,
      generatedAt: now.toISOString(),
      limitations: [...result.limitations]
    });
  }

  async buildIncidentBrief(
    serviceId: string,
    lookbackHours = 24,
    maxChanges = 10,
    maxWorkflowRuns = 10
  ): Promise<IncidentBriefOutput> {
    const service = this.requireService(serviceId);
    const now = this.clock();
    const generatedAt = now.toISOString();
    const window = calculateWindow(lookbackHours, now);

    const [health, changes, workflowRunsResult] = await Promise.all([
      this.collectHealth(service, generatedAt),
      this.collectChanges(service, {
        ...window,
        limit: maxChanges,
        observedAt: generatedAt
      }),
      this.collectWorkflowRuns(service, {
        ...window,
        limit: maxWorkflowRuns
      })
    ]);

    const workflowRunsOutput = RecentWorkflowRunsOutputSchema.parse({
      serviceId: service.id,
      range: window,
      workflowRuns: [...workflowRunsResult.workflowRuns],
      totalCount: workflowRunsResult.totalCount,
      sourceState: workflowRunsResult.sourceState,
      generatedAt,
      limitations: [...workflowRunsResult.limitations]
    });

    const workflowEvidence = toWorkflowRunEvidence(
      workflowRunsOutput.workflowRuns,
      generatedAt
    );

    const evidence = sortEvidence([
      ...toStatusPageEvidence(service, health),
      ...changes.changes,
      ...workflowEvidence
    ]);

    const signals: IncidentBriefOutput["signals"] = [];

    for (const incident of health.activeIncidents) {
      signals.push({
        kind: "active_incident_reported",
        evidenceIds: ["statuspage:incident:" + incident.id]
      });
    }

    for (const component of health.components) {
      if (component.status.toLowerCase() !== "operational") {
        signals.push({
          kind: "degraded_component",
          evidenceIds: ["statuspage:component:" + component.id]
        });
      }
    }

    const repositoryChangeIds = changes.changes.map(
      (change) => change.evidenceId
    );
    if (repositoryChangeIds.length > 0) {
      signals.push({
        kind: "repository_change",
        evidenceIds: repositoryChangeIds
      });
    }

    const workflowEvidenceIds = workflowEvidence.map(
      (item) => item.evidenceId
    );
    if (workflowEvidenceIds.length > 0) {
      signals.push({
        kind: "workflow_run",
        evidenceIds: workflowEvidenceIds
      });
    }

    const limitations = [
      ...health.limitations,
      ...changes.limitations,
      ...workflowRunsResult.limitations,
      ...CAUSALITY_LIMITATIONS
    ];

    const output = {
      serviceId: service.id,
      serviceName: service.name,
      window: { ...window, lookbackHours },
      dataCompleteness: completeness(
        health.sourceState,
        changes.sourceState,
        workflowRunsResult.sourceState
      ),
      sourceStatus: {
        statuspage: health.sourceState,
        github: changes.sourceState,
        githubActions: workflowRunsResult.sourceState
      },
      workflowRuns: workflowRunsOutput.workflowRuns,
      workflowRunsTotalCount: workflowRunsOutput.totalCount,
      evidence,
      signals,
      interpretationBoundary: "temporal_context_only" as const,
      limitations: [...new Set(limitations)],
      generatedAt
    };

    return IncidentBriefOutputSchema.parse(output);
  }
}
