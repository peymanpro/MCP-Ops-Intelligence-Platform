import type { StatusPageGateway } from "../../application/ports.js";
import type { ServiceHealthOutput } from "../../application/schemas.js";
import type { ServiceDefinition } from "../../domain/service.js";
import { TtlCache } from "../cache/ttl-cache.js";
import { JsonHttpClient } from "../http/json-http-client.js";
import { StatusPageSummarySchema } from "./statuspage.schemas.js";

const STATUSPAGE_CACHE_TTL_MS = 30_000;

function normalizeTimestamp(
  value: string | null | undefined,
  fallback: string,
  limitations: string[],
  label: string
): string {
  if (value) {
    const timestamp = Date.parse(value);
    if (Number.isFinite(timestamp)) {
      return new Date(timestamp).toISOString();
    }
  }

  limitations.push(label + " did not include a valid timestamp; observation time was used.");
  return fallback;
}

function mapIndicator(value: string): ServiceHealthOutput["overallIndicator"] {
  switch (value) {
    case "none":
    case "minor":
    case "major":
    case "critical":
      return value;
    default:
      return "unknown";
  }
}

export class StatusPageAdapter implements StatusPageGateway {
  constructor(
    private readonly http: JsonHttpClient,
    private readonly cache: TtlCache
  ) {}

  async getServiceHealth(
    service: ServiceDefinition,
    observedAt: string
  ): Promise<ServiceHealthOutput> {
    const endpoint = new URL(
      "/api/v2/summary.json",
      service.statusPage.baseUrl
    ).toString();

    const raw = await this.cache.getOrLoad(
      endpoint,
      STATUSPAGE_CACHE_TTL_MS,
      () => this.http.getJson(endpoint)
    );
    const summary = StatusPageSummarySchema.parse(raw);
    const limitations: string[] = [];

    const components = summary.components.map((component) => ({
      id: component.id,
      name: component.name,
      status: component.status,
      updatedAt: normalizeTimestamp(
        component.updated_at,
        observedAt,
        limitations,
        "Component " + component.id
      )
    }));

    const activeIncidents = summary.incidents.map((incident) => {
      const incidentUrl = new URL(
        "/incidents/" + encodeURIComponent(incident.id),
        service.statusPage.baseUrl
      ).toString();

      return {
        id: incident.id,
        name: incident.name,
        status: incident.status,
        impact: incident.impact ?? null,
        createdAt: normalizeTimestamp(
          incident.created_at,
          observedAt,
          limitations,
          "Incident " + incident.id + " creation metadata"
        ),
        updatedAt: normalizeTimestamp(
          incident.updated_at,
          observedAt,
          limitations,
          "Incident " + incident.id + " update metadata"
        ),
        url: incidentUrl
      };
    });

    if (mapIndicator(summary.status.indicator) === "unknown") {
      limitations.push(
        "Statuspage returned an unrecognized overall status indicator."
      );
    }

    return {
      serviceId: service.id,
      serviceName: summary.page.name || service.name,
      overallIndicator: mapIndicator(summary.status.indicator),
      components,
      activeIncidents,
      sourceState: "available",
      observedAt,
      limitations
    };
  }
}
