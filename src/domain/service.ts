/**
 * Shared service identifier constraints.
 *
 * The same identifier is accepted at the MCP boundary and in the operator-owned
 * service registry. It is intentionally not an arbitrary URL or filesystem path.
 */
export const SERVICE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,39}$/;

export interface ServiceDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly statusPage: {
    readonly subdomain: string;
  };
  readonly github: {
    readonly owner: string;
    readonly repo: string;
  };
  readonly runbookPath: string;
}
