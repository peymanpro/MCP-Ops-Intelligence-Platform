import type { Evidence } from "../domain/evidence.js";
import type { ProviderState } from "../domain/provider-state.js";
import type { ServiceDefinition } from "../domain/service.js";
import type {
  ServiceHealthOutput,
  WorkflowRunDto
} from "./schemas.js";

export interface StatusPageGateway {
  getServiceHealth(
    service: ServiceDefinition,
    observedAt: string
  ): Promise<ServiceHealthOutput>;
}

export interface GitHubChangesQuery {
  readonly from: string;
  readonly to: string;
  readonly limit: number;
  readonly observedAt: string;
}

export interface GitHubChangesResult {
  readonly changes: readonly Evidence[];
  readonly sourceState: ProviderState;
  readonly limitations: readonly string[];
}

export interface GitHubWorkflowRunsQuery {
  readonly from: string;
  readonly to: string;
  readonly limit: number;
}

export interface GitHubWorkflowRunsResult {
  readonly workflowRuns: readonly WorkflowRunDto[];
  readonly totalCount: number;
  readonly sourceState: ProviderState;
  readonly limitations: readonly string[];
}

export interface GitHubGateway {
  getRecentChanges(
    service: ServiceDefinition,
    query: GitHubChangesQuery
  ): Promise<GitHubChangesResult>;

  getRecentWorkflowRuns(
    service: ServiceDefinition,
    query: GitHubWorkflowRunsQuery
  ): Promise<GitHubWorkflowRunsResult>;
}
