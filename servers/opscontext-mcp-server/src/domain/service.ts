/**
 * Shared service identifier constraints.
 *
 * The identifier is deliberately separate from provider URLs and filesystem
 * paths. MCP callers can only select a service already configured by an operator.
 */
export const SERVICE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,39}$/;

export interface ServiceDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly statusPage: {
    readonly baseUrl: string;
  };
  readonly github: {
    readonly owner: string;
    readonly repo: string;
  };
  readonly runbookPath: string;
}

export interface ServiceCatalog {
  list(): readonly ServiceDefinition[];
  getById(serviceId: string): ServiceDefinition | undefined;
}
