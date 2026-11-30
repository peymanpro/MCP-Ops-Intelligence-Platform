import * as z from "zod/v4";

import { EVIDENCE_KINDS, EVIDENCE_SOURCES } from "../domain/evidence.js";
import { DATA_COMPLETENESS, PROVIDER_STATES } from "../domain/provider-state.js";
import { SERVICE_ID_PATTERN } from "../domain/service.js";

/**
 * Provider timestamps are normalized to UTC ISO-8601 strings by adapters.
 * The schema requires a full UTC timestamp and rejects unparseable dates.
 */
export const UtcTimestampSchema = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/,
    "Expected a UTC ISO-8601 timestamp"
  )
  .refine(
    (value) => Number.isFinite(Date.parse(value)),
    "Expected a valid UTC timestamp"
  );

export const ServiceIdSchema = z
  .string()
  .regex(SERVICE_ID_PATTERN, "Invalid service identifier");

export const GetServiceHealthInputSchema = z
  .object({
    serviceId: ServiceIdSchema
  })
  .strict();

export const GetRecentChangesInputSchema = z
  .object({
    serviceId: ServiceIdSchema,
    lookbackHours: z.number().int().min(1).max(168).default(24),
    limit: z.number().int().min(1).max(20).default(10)
  })
  .strict();

export const BuildIncidentBriefInputSchema = z
  .object({
    serviceId: ServiceIdSchema,
    lookbackHours: z.number().int().min(1).max(168).default(24),
    maxChanges: z.number().int().min(1).max(30).default(10)
  })
  .strict();

export const EvidenceSchema = z
  .object({
    evidenceId: z.string().min(1),
    source: z.enum(EVIDENCE_SOURCES),
    kind: z.enum(EVIDENCE_KINDS),
    title: z.string().min(1),
    summary: z.string().nullable(),
    eventAt: UtcTimestampSchema.nullable(),
    observedAt: UtcTimestampSchema,
    url: z.url().refine((value) => value.startsWith("https://")),
    status: z.string().nullable()
  })
  .strict();

export const ServiceHealthOutputSchema = z
  .object({
    serviceId: ServiceIdSchema,
    serviceName: z.string().min(1),
    overallIndicator: z.enum([
      "none",
      "minor",
      "major",
      "critical",
      "unknown"
    ]),
    components: z.array(
      z
        .object({
          id: z.string().min(1),
          name: z.string().min(1),
          status: z.string().min(1),
          updatedAt: UtcTimestampSchema
        })
        .strict()
    ),
    activeIncidents: z.array(
      z
        .object({
          id: z.string().min(1),
          name: z.string().min(1),
          status: z.string().min(1),
          impact: z.string().nullable(),
          createdAt: UtcTimestampSchema,
          updatedAt: UtcTimestampSchema,
          url: z.url().refine((value) => value.startsWith("https://"))
        })
        .strict()
    ),
    sourceState: z.enum(PROVIDER_STATES),
    observedAt: UtcTimestampSchema,
    limitations: z.array(z.string())
  })
  .strict();

export const RecentChangesOutputSchema = z
  .object({
    serviceId: ServiceIdSchema,
    range: z
      .object({
        from: UtcTimestampSchema,
        to: UtcTimestampSchema
      })
      .strict(),
    changes: z.array(EvidenceSchema),
    sourceState: z.enum(PROVIDER_STATES),
    generatedAt: UtcTimestampSchema,
    limitations: z.array(z.string())
  })
  .strict();

export const IncidentBriefOutputSchema = z
  .object({
    serviceId: ServiceIdSchema,
    serviceName: z.string().min(1),
    window: z
      .object({
        from: UtcTimestampSchema,
        to: UtcTimestampSchema,
        lookbackHours: z.number().int().min(1).max(168)
      })
      .strict(),
    dataCompleteness: z.enum(DATA_COMPLETENESS),
    sourceStatus: z
      .object({
        statuspage: z.enum(PROVIDER_STATES),
        github: z.enum(PROVIDER_STATES)
      })
      .strict(),
    evidence: z.array(EvidenceSchema),
    signals: z.array(
      z
        .object({
          kind: z.enum([
            "active_incident_reported",
            "degraded_component",
            "repository_change"
          ]),
          evidenceIds: z.array(z.string().min(1)).min(1)
        })
        .strict()
    ),
    interpretationBoundary: z.literal("temporal_context_only"),
    limitations: z.array(z.string()),
    generatedAt: UtcTimestampSchema
  })
  .strict();

export type GetServiceHealthInput = z.infer<
  typeof GetServiceHealthInputSchema
>;
export type GetRecentChangesInput = z.infer<
  typeof GetRecentChangesInputSchema
>;
export type BuildIncidentBriefInput = z.infer<
  typeof BuildIncidentBriefInputSchema
>;
export type EvidenceDto = z.infer<typeof EvidenceSchema>;
export type ServiceHealthOutput = z.infer<typeof ServiceHealthOutputSchema>;
export type RecentChangesOutput = z.infer<typeof RecentChangesOutputSchema>;
export type IncidentBriefOutput = z.infer<typeof IncidentBriefOutputSchema>;
