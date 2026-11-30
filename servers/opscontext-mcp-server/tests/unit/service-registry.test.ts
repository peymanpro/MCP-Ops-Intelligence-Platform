import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { ServiceNotFoundError } from "../../src/application/ops-context-service.js";
import {
  createServiceRegistry,
  loadServiceRegistry
} from "../../src/infrastructure/registry/service-registry.js";
import { ServiceRegistryConfigSchema } from "../../src/infrastructure/registry/service-registry.schema.js";

const validConfig = {
  services: [
    {
      id: "payments-api",
      name: "Payments API",
      description: "Payment processing service",
      statusPage: { baseUrl: "https://status.example.com" },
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

  it("rejects non-HTTPS Statuspage origins", () => {
    const unsafeConfig = {
      services: [
        {
          ...validConfig.services[0]!,
          statusPage: { baseUrl: "http://status.example.com" }
        }
      ]
    };

    expect(
      ServiceRegistryConfigSchema.safeParse(unsafeConfig).success
    ).toBe(false);
  });

  it("rejects Statuspage URLs containing paths or credentials", () => {
    for (const baseUrl of [
      "https://user:pass@status.example.com",
      "https://status.example.com/admin"
    ]) {
      const unsafeConfig = {
        services: [
          {
            ...validConfig.services[0]!,
            statusPage: { baseUrl }
          }
        ]
      };

      expect(
        ServiceRegistryConfigSchema.safeParse(unsafeConfig).success
      ).toBe(false);
    }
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

  it("loads the bundled public demo registry", async () => {
    const configPath = fileURLToPath(
      new URL("../../config/services.demo.json", import.meta.url)
    );
    const registry = await loadServiceRegistry(configPath);
    const service = registry.getById("github-platform");

    expect(service).toMatchObject({
      name: "GitHub Platform",
      statusPage: { baseUrl: "https://www.githubstatus.com" },
      github: { owner: "github", repo: "docs" },
      runbookPath: "github-platform.md"
    });
  });

  it("exposes a typed not-found error for application use", () => {
    expect(new ServiceNotFoundError("unknown-service").name).toBe(
      "ServiceNotFoundError"
    );
  });
});
