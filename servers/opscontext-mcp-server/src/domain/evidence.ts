export const EVIDENCE_SOURCES = [
  "statuspage",
  "github",
  "github_actions"
] as const;

export type EvidenceSource = (typeof EVIDENCE_SOURCES)[number];

export const EVIDENCE_KINDS = [
  "incident",
  "component",
  "release",
  "commit",
  "workflow_run"
] as const;

export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

/**
 * Normalized, source-attributed information.
 *
 * eventAt describes the timestamp reported by the provider. observedAt records
 * when OpsContext received the information. A missing provider timestamp stays
 * null; it must not be silently replaced with observedAt.
 */
export interface Evidence {
  readonly evidenceId: string;
  readonly source: EvidenceSource;
  readonly kind: EvidenceKind;
  readonly title: string;
  readonly summary: string | null;
  readonly eventAt: string | null;
  readonly observedAt: string;
  readonly url: string;
  readonly status: string | null;
}
