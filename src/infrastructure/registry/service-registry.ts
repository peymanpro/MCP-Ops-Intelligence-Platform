import { readFile } from "node:fs/promises";

import type { ServiceCatalog, ServiceDefinition } from "../../domain/service.js";
import { ServiceRegistryConfigSchema } from "./service-registry.schema.js";

/**
 * Builds an immutable read-only catalog from operator-supplied configuration.
 * The MCP boundary resolves caller-provided IDs through this catalog and never
 * accepts provider URLs or filesystem paths directly from a model.
 */
export function createServiceRegistry(input: unknown): ServiceCatalog {
  const config = ServiceRegistryConfigSchema.parse(input);
  const services = config.services.map(
    (service): ServiceDefinition => ({
      id: service.id,
      name: service.name,
      description: service.description,
      statusPage: { baseUrl: service.statusPage.baseUrl },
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
): Promise<ServiceCatalog> {
  const content = await readFile(filePath, "utf8");

  let input: unknown;
  try {
    input = JSON.parse(content) as unknown;
  } catch (error) {
    throw new Error(
      "Service registry at " + filePath + " is not valid JSON.",
      { cause: error }
    );
  }

  return createServiceRegistry(input);
}
