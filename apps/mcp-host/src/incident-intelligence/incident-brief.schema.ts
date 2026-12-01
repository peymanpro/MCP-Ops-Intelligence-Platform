import { z } from "zod";

/**
 * Host-side contract for the remote MCP incident brief.
 *
 * The Host validates data received over the MCP boundary. Keeping this
 * boundary schema inside the Host prevents its build from reaching into the
 * MCP Server's source tree and makes the runtime trust boundary explicit.
 */
const UtcTimestampSchema = z.iso.datetime();

const EvidenceSchema = z.object({
  evidenceId: z.string().min(1),
  source: z.enum(["statuspage", "github", "github_actions"]),
  kind: z.enum(["incident", "component", "release", "commit", "workflow_run"]),
  title: z.string().min(1),
  summary: z.string().nullable(),
  eventAt: UtcTimestampSchema.nullable(),
  observedAt: UtcTimestampSchema,
  url: z.url(),
  status: z.string().nullable()
}).strict();

const WorkflowRunSchema = z.object({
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
}).strict();

export const IncidentBriefOutputSchema = z.object({
  serviceId: z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/),
  serviceName: z.string().min(1),
  window: z.object({
    from: UtcTimestampSchema,
    to: UtcTimestampSchema,
    lookbackHours: z.number().int().min(1).max(168)
  }).strict(),
  dataCompleteness: z.enum(["complete", "partial", "unavailable"]),
  sourceStatus: z.object({
    statuspage: z.enum(["available", "partial", "unavailable", "not_configured"]),
    github: z.enum(["available", "partial", "unavailable", "not_configured"]),
    githubActions: z.enum(["available", "partial", "unavailable", "not_configured"])
  }).strict(),
  workflowRuns: z.array(WorkflowRunSchema),
  workflowRunsTotalCount: z.number().int().min(0),
  evidence: z.array(EvidenceSchema),
  signals: z.array(z.object({
    kind: z.enum([
      "active_incident_reported",
      "degraded_component",
      "repository_change",
      "workflow_run"
    ]),
    evidenceIds: z.array(z.string().min(1)).min(1)
  }).strict()),
  interpretationBoundary: z.literal("temporal_context_only"),
  limitations: z.array(z.string()),
  generatedAt: UtcTimestampSchema
}).strict();

export type IncidentBriefOutput = z.infer<typeof IncidentBriefOutputSchema>;
