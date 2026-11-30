import { describe, expect, it } from "vitest";

import {
  createServiceRegistry,
  ServiceNotFoundError
} from "../../src/infrastructure/registry/service-registry.js";
import { ServiceRegistryConfigSchema } from "../../src/infrastructure/registry/service-registry.schema.js";

const validConfig = {
  services: [
    {
      id: "payments-api",
      name: "Payments API",
      description: "Payment processing service",
      statusPage: { subdomain: "example-status" },
      github: { owner: "example-org", repo: "payments-api" },
      runbookPath: "payments-api.md"
    }
  ]
};

describe("service registry schema", () => {
  it("accepts a valid registry", () => {
    expect(ServiceRegistryConfigSchema.safeParse(validConfig).success).toBe(
      true
    );
  });

  it("rejects duplicate service identifiers", () => {
    const duplicateConfig = {
      services: [...validConfig.services, ...validConfig.services]
    };

    expect(
      ServiceRegistryConfigSchema.safeParse(duplicateConfig).success
    ).toBe(false);
  });

  it("rejects runbook paths that can escape the runbooks directory", () => {
    const unsafeConfig = {
      services: [
        {
          ...validConfig.services[0]!,
          runbookPath: "../secrets.md"
        }
      ]
    };

    expect(
      ServiceRegistryConfigSchema.safeParse(unsafeConfig).success
    ).toBe(false);
  });
});

describe("service registry", () => {
  it("returns a known service and a stable list", () => {
    const registry = createServiceRegistry(validConfig);

    expect(registry.getById("payments-api")?.name).toBe("Payments API");
    expect(registry.list()).toHaveLength(1);
  });

  it("returns undefined for unknown services", () => {
    const registry = createServiceRegistry(validConfig);

    expect(registry.getById("unknown-service")).toBeUndefined();
  });

  it("exposes a typed not-found error for application use", () => {
    expect(new ServiceNotFoundError("unknown-service").name).toBe(
      "ServiceNotFoundError"
    );
  });
});
