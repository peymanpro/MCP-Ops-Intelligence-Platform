import { readFile } from "node:fs/promises";

import type { ServiceDefinition } from "../../domain/service.js";
import { ServiceRegistryConfigSchema } from "./service-registry.schema.js";

export interface ServiceRegistry {
  list(): readonly ServiceDefinition[];
  getById(serviceId: string): ServiceDefinition | undefined;
}

export class ServiceNotFoundError extends Error {
  constructor(serviceId: string) {
    super(`Service "${serviceId}" is not present in the service registry.`);
    this.name = "ServiceNotFoundError";
  }
}

/**
 * Builds an immutable read-only registry from operator-supplied configuration.
 * The MCP boundary should resolve model-provided IDs through this registry and
 * must never accept provider URLs or filesystem paths directly from a model.
 */
export function createServiceRegistry(input: unknown): ServiceRegistry {
  const config = ServiceRegistryConfigSchema.parse(input);
  const services = config.services.map(
    (service): ServiceDefinition => ({
      id: service.id,
      name: service.name,
      description: service.description,
      statusPage: { subdomain: service.statusPage.subdomain },
      github: {
        owner: service.github.owner,
        repo: service.github.repo
      },
      runbookPath: service.runbookPath
    })
  );

  const byId = new Map(
    services.map((service) => [service.id, service] as const)
  );
  const snapshot = Object.freeze([...services]);

  return Object.freeze({
    list: () => snapshot,
    getById: (serviceId: string) => byId.get(serviceId)
  });
}

export async function loadServiceRegistry(
  filePath: string
): Promise<ServiceRegistry> {
  const content = await readFile(filePath, "utf8");

  let input: unknown;
  try {
    input = JSON.parse(content) as unknown;
  } catch (error) {
    throw new Error(
      `Service registry at "${filePath}" is not valid JSON.`,
      { cause: error }
    );
  }

  return createServiceRegistry(input);
}
