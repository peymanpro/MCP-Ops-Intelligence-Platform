import { z } from "zod";

export const IncidentAnalysisSchema = z.object({
  assessment: z.enum(["no_active_issue_reported", "investigate", "degraded", "major_incident", "insufficient_evidence"]),
  executiveSummary: z.string().min(1).max(1200),
  findings: z.array(z.object({
    severity: z.enum(["info", "low", "medium", "high", "critical"]),
    statement: z.string().min(1).max(600),
    evidenceIds: z.array(z.string().min(1)).min(1).max(20)
  }).strict()).max(12),
  recommendedActions: z.array(z.object({
    priority: z.enum(["now", "next", "later"]),
    action: z.string().min(1).max(500),
    rationaleEvidenceIds: z.array(z.string().min(1)).max(20)
  }).strict()).max(10),
  uncertainties: z.array(z.string().min(1).max(400)).max(10),
  confidence: z.enum(["low", "moderate", "high"])
}).strict();

export type IncidentAnalysis = z.infer<typeof IncidentAnalysisSchema>;
