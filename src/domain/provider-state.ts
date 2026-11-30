export const PROVIDER_STATES = [
  "available",
  "partial",
  "unavailable",
  "not_configured"
] as const;

export type ProviderState = (typeof PROVIDER_STATES)[number];

export const DATA_COMPLETENESS = [
  "complete",
  "partial",
  "unavailable"
] as const;

export type DataCompleteness = (typeof DATA_COMPLETENESS)[number];
