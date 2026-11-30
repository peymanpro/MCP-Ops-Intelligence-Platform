import * as z from "zod/v4";

import { EVIDENCE_KINDS, EVIDENCE_SOURCES } from "../domain/evidence.js";
import {
  DATA_COMPLETENESS,
  PROVIDER_STATES
} from "../domain/provider-state.js";
import { SERVICE_ID_PATTERN } from "../domain/service.js";

/**
 * SDK-facing schemas must be convertible to JSON Schema. Provider adapters
 * normalize timestamps to UTC before values cross this application boundary.
 */
export const UtcTimestampSchema = z.iso.datetime();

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

export const GetRecentWorkflowRunsInputSchema = z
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
    maxChanges: z.number().int().min(1).max(30).default(10),
    maxWorkflowRuns: z.number().int().min(1).max(20).default(10)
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
    url: z.url(),
    status: z.string().nullable()
  })
  .strict();

export const WorkflowRunSchema = z
  .object({
    runId: z.number().int().positive(),
    name: z.string().min(1),
    event: z.string().min(1),
    status: z.string().min(1),
    conclusion: z.string().nullable(),
    headBranch: z.string().nullable(),
    headSha: z.string().min(1),
    createdAt: UtcTimestampSchema,
    updatedAt: UtcTimestampSchema,
    url: z.url()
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
          url: z.url()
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

export const RecentWorkflowRunsOutputSchema = z
  .object({
    serviceId: ServiceIdSchema,
    range: z
      .object({
        from: UtcTimestampSchema,
        to: UtcTimestampSchema
      })
      .strict(),
    workflowRuns: z.array(WorkflowRunSchema),
    totalCount: z.number().int().min(0),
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
        github: z.enum(PROVIDER_STATES),
        githubActions: z.enum(PROVIDER_STATES)
      })
      .strict(),
    workflowRuns: z.array(WorkflowRunSchema),
    workflowRunsTotalCount: z.number().int().min(0),
    evidence: z.array(EvidenceSchema),
    signals: z.array(
      z
        .object({
          kind: z.enum([
            "active_incident_reported",
            "degraded_component",
            "repository_change",
            "workflow_run"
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
export type GetRecentWorkflowRunsInput = z.infer<
  typeof GetRecentWorkflowRunsInputSchema
>;
export type BuildIncidentBriefInput = z.infer<
  typeof BuildIncidentBriefInputSchema
>;
export type EvidenceDto = z.infer<typeof EvidenceSchema>;
export type WorkflowRunDto = z.infer<typeof WorkflowRunSchema>;
export type ServiceHealthOutput = z.infer<typeof ServiceHealthOutputSchema>;
export type RecentChangesOutput = z.infer<typeof RecentChangesOutputSchema>;
export type RecentWorkflowRunsOutput = z.infer<
  typeof RecentWorkflowRunsOutputSchema
>;
export type IncidentBriefOutput = z.infer<typeof IncidentBriefOutputSchema>;
