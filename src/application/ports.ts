import type { Evidence } from "../domain/evidence.js";
import type { ProviderState } from "../domain/provider-state.js";
import type { ServiceDefinition } from "../domain/service.js";
import type { ServiceHealthOutput } from "./schemas.js";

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

export interface GitHubGateway {
  getRecentChanges(
    service: ServiceDefinition,
    query: GitHubChangesQuery
  ): Promise<GitHubChangesResult>;
}
