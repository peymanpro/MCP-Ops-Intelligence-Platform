export type ProviderState = "available" | "partial" | "unavailable" | "not_configured";

export interface EvidenceItem {
  evidenceId: string;
  source: "statuspage" | "github" | "github_actions";
  kind: string;
  title: string;
  summary: string | null;
  eventAt: string | null;
  observedAt: string;
  url: string;
  status: string | null;
}

export interface IncidentBrief {
  serviceId: string;
  serviceName: string;
  window: { from: string; to: string; lookbackHours: number };
  dataCompleteness: "complete" | "partial" | "unavailable";
  sourceStatus: {
    statuspage: ProviderState;
    github: ProviderState;
    githubActions: ProviderState;
  };
  workflowRunsTotalCount: number;
  workflowRuns: Array<{
    runId: number;
    name: string;
    event: string;
    status: string;
    conclusion: string | null;
    headBranch: string | null;
    headSha: string;
    createdAt: string;
    updatedAt: string;
    url: string;
  }>;
  evidence: EvidenceItem[];
  signals: Array<{ kind: string; evidenceIds: string[] }>;
  interpretationBoundary: "temporal_context_only";
  limitations: string[];
  generatedAt: string;
}

export interface IncidentAnalysis {
  assessment: "no_active_issue_reported" | "investigate" | "degraded" | "major_incident" | "insufficient_evidence";
  executiveSummary: string;
  findings: Array<{
    severity: "info" | "low" | "medium" | "high" | "critical";
    statement: string;
    evidenceIds: string[];
  }>;
  recommendedActions: Array<{
    priority: "now" | "next" | "later";
    action: string;
    rationaleEvidenceIds: string[];
  }>;
  uncertainties: string[];
  confidence: "low" | "moderate" | "high";
}

export interface IncidentResult {
  brief: IncidentBrief;
  analysis: IncidentAnalysis | null;
  analysisStatus: "available" | "not_configured";
}

export interface SessionState {
  authenticated: boolean;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers
  });

  const text = await response.text();
  let payload: unknown = {};
  if (text) {
    try { payload = JSON.parse(text); }
    catch { payload = { message: text }; }
  }

  if (!response.ok) {
    const message = typeof payload === "object" && payload !== null && "message" in payload
      ? String((payload as { message: unknown }).message)
      : "Request failed with HTTP " + response.status;
    throw new Error(message);
  }
  return payload as T;
}

export function isValidServiceId(value: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,39}$/.test(value);
}

export function getSession(): Promise<SessionState> {
  return request<SessionState>("/api/dashboard/session");
}

export function login(password: string): Promise<SessionState> {
  return request<SessionState>("/api/dashboard/session", {
    method: "POST",
    body: JSON.stringify({ password })
  });
}

export function logout(): Promise<void> {
  return request<void>("/api/dashboard/session", { method: "DELETE" });
}

export function analyzeIncident(serviceId: string, lookbackHours: number): Promise<IncidentResult> {
  return request<IncidentResult>("/api/dashboard/analyze", {
    method: "POST",
    body: JSON.stringify({ serviceId, lookbackHours })
  });
}

export function formatTimestamp(value: string | null): string {
  if (!value) return "Time not reported";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Invalid timestamp"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}
