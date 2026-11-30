import * as z from "zod/v4";

import { SERVICE_ID_PATTERN } from "../../domain/service.js";

const StatusPageSubdomainSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(
    /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/,
    "Expected a Statuspage subdomain"
  );

const GitHubOwnerSchema = z
  .string()
  .min(1)
  .max(39)
  .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/);

const GitHubRepositorySchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[A-Za-z0-9._-]+$/);

const RunbookPathSchema = z
  .string()
  .regex(
    /^[a-z0-9][a-z0-9-]*\.md$/,
    "Runbook path must be a plain Markdown filename"
  );

export const ServiceDefinitionSchema = z
  .object({
    id: z.string().regex(SERVICE_ID_PATTERN),
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().max(500),
    statusPage: z
      .object({
        subdomain: StatusPageSubdomainSchema
      })
      .strict(),
    github: z
      .object({
        owner: GitHubOwnerSchema,
        repo: GitHubRepositorySchema
      })
      .strict(),
    runbookPath: RunbookPathSchema
  })
  .strict();

export const ServiceRegistryConfigSchema = z
  .object({
    services: z.array(ServiceDefinitionSchema).min(1)
  })
  .strict()
  .superRefine((config, context) => {
    const seen = new Set<string>();

    config.services.forEach((service, index) => {
      if (seen.has(service.id)) {
        context.addIssue({
          code: "custom",
          path: ["services", index, "id"],
          message: `Duplicate service id: ${service.id}`
        });
      }

      seen.add(service.id);
    });
  });

export type ParsedServiceDefinition = z.infer<
  typeof ServiceDefinitionSchema
>;
export type ParsedServiceRegistryConfig = z.infer<
  typeof ServiceRegistryConfigSchema
>;
