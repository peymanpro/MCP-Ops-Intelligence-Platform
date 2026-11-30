import { describe, expect, it, vi } from "vitest";

import type { ServiceDefinition } from "../../src/domain/service.js";
import { TtlCache } from "../../src/infrastructure/cache/ttl-cache.js";
import { GitHubAdapter } from "../../src/infrastructure/github/github-adapter.js";
import { JsonHttpClient } from "../../src/infrastructure/http/json-http-client.js";
import { StatusPageAdapter } from "../../src/infrastructure/statuspage/statuspage-adapter.js";

const service: ServiceDefinition = {
  id: "payments-api",
  name: "Payments API",
  description: "Payment processing",
  statusPage: {
    baseUrl: "https://status.example.com"
  },
  github: {
    owner: "example-org",
    repo: "payments-api"
  },
  runbookPath: "payments-api.md"
};

const observedAt = "2026-11-30T12:00:00.000Z";
const query = {
  from: "2026-11-30T00:00:00.000Z",
  to: observedAt,
  limit: 10,
  observedAt
};

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" }
  });
}

describe("StatusPageAdapter", () => {
  it("maps a public summary into normalized health and keeps source timestamps", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        page: {
          name: "Payments Status",
          url: "https://status.example.com"
        },
        status: {
          indicator: "major",
          description: "Service disruption"
        },
        components: [
          {
            id: "database",
            name: "Database",
            status: "partial_outage",
            updated_at: "2026-11-30T11:50:00+00:00"
          }
        ],
        incidents: [
          {
            id: "incident/42",
            name: "Elevated payment errors",
            status: "investigating",
            impact: "major",
            created_at: "2026-11-30T11:30:00Z",
            updated_at: "2026-11-30T11:55:00Z",
            shortlink: "https://status.example.com/incidents/incident-42"
          }
        ]
      })
    );
    const adapter = new StatusPageAdapter(
      new JsonHttpClient({ fetchImpl }),
      new TtlCache()
    );

    const result = await adapter.getServiceHealth(service, observedAt);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe(
      "https://status.example.com/api/v2/summary.json"
    );
    expect(result).toMatchObject({
      serviceId: "payments-api",
      serviceName: "Payments Status",
      overallIndicator: "major",
      sourceState: "available",
      observedAt,
      components: [
        {
          id: "database",
          status: "partial_outage",
          updatedAt: "2026-11-30T11:50:00.000Z"
        }
      ],
      activeIncidents: [
        {
          id: "incident/42",
          name: "Elevated payment errors",
          impact: "major",
          createdAt: "2026-11-30T11:30:00.000Z",
          updatedAt: "2026-11-30T11:55:00.000Z",
          url: "https://status.example.com/incidents/incident%2F42"
        }
      ],
      limitations: []
    });
  });

  it("uses observation time only as an explicit fallback for invalid provider timestamps", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        page: {
          name: "Payments Status",
          url: "https://status.example.com"
        },
        status: {
          indicator: "operational",
          description: "All systems operational"
        },
        components: [
          {
            id: "database",
            name: "Database",
            status: "operational",
            updated_at: null
          }
        ],
        incidents: []
      })
    );
    const adapter = new StatusPageAdapter(
      new JsonHttpClient({ fetchImpl }),
      new TtlCache()
    );

    const result = await adapter.getServiceHealth(service, observedAt);

    expect(result.overallIndicator).toBe("unknown");
    expect(result.components[0]?.updatedAt).toBe(observedAt);
    expect(result.limitations).toContain(
      "Component database did not include a valid timestamp; observation time was used."
    );
    expect(result.limitations).toContain(
      "Statuspage returned an unrecognized overall status indicator."
    );
  });

  it("caches the provider response but uses the current observation timestamp", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        page: {
          name: "Payments Status",
          url: "https://status.example.com"
        },
        status: {
          indicator: "none",
          description: "All systems operational"
        },
        components: [],
        incidents: []
      })
    );
    const adapter = new StatusPageAdapter(
      new JsonHttpClient({ fetchImpl }),
      new TtlCache()
    );

    const first = await adapter.getServiceHealth(service, observedAt);
    const laterObservedAt = "2026-11-30T12:00:10.000Z";
    const second = await adapter.getServiceHealth(service, laterObservedAt);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(first.observedAt).toBe(observedAt);
    expect(second.observedAt).toBe(laterObservedAt);
  });
});

describe("GitHubAdapter", () => {
  it("normalizes releases and commits, filters by the requested time window, and sends versioned headers", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(
      async (input, init) => {
        const url = new URL(String(input));

        expect(init?.method).toBe("GET");
        expect(new Headers(init?.headers).get("accept")).toBe(
          "application/vnd.github+json"
        );
        expect(new Headers(init?.headers).get("X-GitHub-Api-Version")).toBe(
          "2026-03-10"
        );

        if (url.pathname.endsWith("/releases")) {
          return jsonResponse([
            {
              tag_name: "v2.0.0",
              name: "Payments 2.0",
              body: "New payment flow",
              html_url: "https://github.com/example-org/payments-api/releases/tag/v2.0.0",
              published_at: "2026-11-30T10:00:00-02:00",
              prerelease: false
            },
            {
              tag_name: "v1.0.0",
              name: "Old release",
              body: null,
              html_url: "https://github.com/example-org/payments-api/releases/tag/v1.0.0",
              published_at: "2026-11-29T23:59:00Z",
              prerelease: false
            }
          ]);
        }

        if (url.pathname.endsWith("/commits")) {
          expect(url.searchParams.get("since")).toBe(query.from);
          expect(url.searchParams.get("until")).toBe(query.to);
          return jsonResponse([
            {
              sha: "abc123",
              html_url: "https://github.com/example-org/payments-api/commit/abc123",
              commit: {
                message: "Improve payment validation\n\nDetails",
                author: { date: "2026-11-30T11:45:00Z" },
                committer: { date: "2026-11-30T11:46:00Z" }
              }
            }
          ]);
        }

        return jsonResponse({ message: "Unexpected endpoint" }, 500);
      }
    );

    const adapter = new GitHubAdapter(
      new JsonHttpClient({ fetchImpl }),
      new TtlCache()
    );

    const result = await adapter.getRecentChanges(service, query);

    expect(result.sourceState).toBe("available");
    expect(result.limitations).toEqual([]);
    expect(result.changes).toHaveLength(2);
    expect(result.changes[0]).toMatchObject({
      evidenceId: "github:release:v2.0.0",
      kind: "release",
      title: "Payments 2.0",
      eventAt: "2026-11-30T12:00:00.000Z",
      status: "published"
    });
    expect(result.changes[1]).toMatchObject({
      evidenceId: "github:commit:abc123",
      source: "github",
      kind: "commit",
      title: "Improve payment validation",
      eventAt: "2026-11-30T11:45:00.000Z",
      observedAt,
      url: "https://github.com/example-org/payments-api/commit/abc123"
    });
    expect(result.changes[0]).toMatchObject({
      evidenceId: "github:release:v2.0.0",
      kind: "release",
      title: "Payments 2.0",
      eventAt: "2026-11-30T12:00:00.000Z",
      status: "published"
    });
  });

  it("returns partial evidence when one GitHub endpoint fails", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(
      async (input) => {
        const url = new URL(String(input));

        if (url.pathname.endsWith("/releases")) {
          return jsonResponse({ message: "Not Found" }, 404);
        }

        return jsonResponse([
          {
            sha: "def456",
            html_url: "https://github.com/example-org/payments-api/commit/def456",
            commit: {
              message: "Fix payment timeout",
              author: { date: null },
              committer: { date: "2026-11-30T11:40:00Z" }
            }
          }
        ]);
      }
    );

    const adapter = new GitHubAdapter(
      new JsonHttpClient({ fetchImpl, maxAttempts: 2 }),
      new TtlCache()
    );

    const result = await adapter.getRecentChanges(service, query);

    expect(result.sourceState).toBe("partial");
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0]).toMatchObject({
      evidenceId: "github:commit:def456",
      title: "Fix payment timeout",
      eventAt: "2026-11-30T11:40:00.000Z"
    });
    expect(result.limitations).toContain(
      "GitHub releases request failed (HTTP 404)."
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("reports unavailable when both endpoint responses violate their expected schemas", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({ unexpected: true })
    );
    const adapter = new GitHubAdapter(
      new JsonHttpClient({ fetchImpl }),
      new TtlCache()
    );

    const result = await adapter.getRecentChanges(service, query);

    expect(result.sourceState).toBe("unavailable");
    expect(result.changes).toEqual([]);
    expect(result.limitations).toContain(
      "GitHub releases response did not match the expected schema."
    );
    expect(result.limitations).toContain(
      "GitHub commits response did not match the expected schema."
    );
  });
});
