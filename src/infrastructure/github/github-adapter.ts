import type {
  GitHubChangesQuery,
  GitHubChangesResult,
  GitHubGateway,
  GitHubWorkflowRunsQuery,
  GitHubWorkflowRunsResult
} from "../../application/ports.js";
import type { Evidence } from "../../domain/evidence.js";
import type { ServiceDefinition } from "../../domain/service.js";
import { TtlCache } from "../cache/ttl-cache.js";
import { HttpRequestError, JsonHttpClient } from "../http/json-http-client.js";
import {
  GitHubCommitsSchema,
  GitHubReleasesSchema,
  GitHubWorkflowRunsEnvelopeSchema
} from "./github.schemas.js";

const GITHUB_API = "https://api.github.com";
const GITHUB_CACHE_TTL_MS = 60_000;
const GITHUB_HEADERS = {
  accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2026-03-10"
};

function errorLabel(error: unknown): string {
  if (error instanceof HttpRequestError && error.statusCode) {
    return "HTTP " + error.statusCode;
  }
  return error instanceof Error ? error.name : "UnknownError";
}

function normalizeTimestamp(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function truncate(value: string | null | undefined, maxLength: number): string | null {
  if (!value) return null;
  const normalized = value.trim();
  if (normalized.length === 0) return null;
  return normalized.length > maxLength
    ? normalized.slice(0, maxLength - 1) + "…"
    : normalized;
}

function withinWindow(
  eventAt: string,
  query: { readonly from: string; readonly to: string }
): boolean {
  const time = Date.parse(eventAt);
  return time >= Date.parse(query.from) && time <= Date.parse(query.to);
}

function githubRepositoryBase(service: ServiceDefinition): string {
  return GITHUB_API + "/repos/" +
    encodeURIComponent(service.github.owner) + "/" +
    encodeURIComponent(service.github.repo);
}

export class GitHubAdapter implements GitHubGateway {
  constructor(
    private readonly http: JsonHttpClient,
    private readonly cache: TtlCache
  ) {}

  async getRecentChanges(
    service: ServiceDefinition,
    query: GitHubChangesQuery
  ): Promise<GitHubChangesResult> {
    const base = githubRepositoryBase(service);

    const releasesUrl = new URL(base + "/releases");
    releasesUrl.searchParams.set("per_page", "100");

    const commitsUrl = new URL(base + "/commits");
    commitsUrl.searchParams.set("since", query.from);
    commitsUrl.searchParams.set("until", query.to);
    commitsUrl.searchParams.set("per_page", "100");

    const [releasesResult, commitsResult] = await Promise.allSettled([
      this.cache.getOrLoad(
        releasesUrl.toString(),
        GITHUB_CACHE_TTL_MS,
        () => this.http.getJson(releasesUrl.toString(), GITHUB_HEADERS)
      ),
      this.cache.getOrLoad(
        commitsUrl.toString(),
        GITHUB_CACHE_TTL_MS,
        () => this.http.getJson(commitsUrl.toString(), GITHUB_HEADERS)
      )
    ]);

    const limitations: string[] = [];
    const evidence: Evidence[] = [];
    let successfulEndpoints = 0;

    if (releasesResult.status === "fulfilled") {
      successfulEndpoints += 1;
      const parsed = GitHubReleasesSchema.safeParse(releasesResult.value);

      if (!parsed.success) {
        successfulEndpoints -= 1;
        limitations.push("GitHub releases response did not match the expected schema.");
      } else {
        for (const release of parsed.data) {
          const eventAt = normalizeTimestamp(release.published_at);
          if (!eventAt) {
            limitations.push(
              "A GitHub release without a valid published_at timestamp was omitted."
            );
            continue;
          }
          if (!withinWindow(eventAt, query)) continue;

          evidence.push({
            evidenceId: "github:release:" + release.tag_name,
            source: "github",
            kind: "release",
            title: truncate(release.name, 180) ?? release.tag_name,
            summary: truncate(release.body, 500),
            eventAt,
            observedAt: query.observedAt,
            url: release.html_url,
            status: release.prerelease ? "prerelease" : "published"
          });
        }

        if (parsed.data.length === 100) {
          limitations.push("Only the first 100 GitHub releases were inspected.");
        }
      }
    } else {
      limitations.push(
        "GitHub releases request failed (" +
        errorLabel(releasesResult.reason) + ")."
      );
    }

    if (commitsResult.status === "fulfilled") {
      successfulEndpoints += 1;
      const parsed = GitHubCommitsSchema.safeParse(commitsResult.value);

      if (!parsed.success) {
        successfulEndpoints -= 1;
        limitations.push("GitHub commits response did not match the expected schema.");
      } else {
        for (const commit of parsed.data) {
          const eventAt = normalizeTimestamp(
            commit.commit.author?.date ?? commit.commit.committer?.date
          );
          if (!eventAt) {
            limitations.push(
              "A GitHub commit without a valid author or committer timestamp was omitted."
            );
            continue;
          }
          if (!withinWindow(eventAt, query)) continue;

          const message = commit.commit.message.split(/\r?\n/, 1)[0] ?? "Commit";
          evidence.push({
            evidenceId: "github:commit:" + commit.sha,
            source: "github",
            kind: "commit",
            title: truncate(message, 180) ?? "Commit",
            summary: null,
            eventAt,
            observedAt: query.observedAt,
            url: commit.html_url,
            status: null
          });
        }

        if (parsed.data.length === 100) {
          limitations.push("Only the first 100 GitHub commits were inspected.");
        }
      }
    } else {
      limitations.push(
        "GitHub commits request failed (" +
        errorLabel(commitsResult.reason) + ")."
      );
    }

    const sourceState =
      successfulEndpoints === 2
        ? "available"
        : successfulEndpoints === 1
          ? "partial"
          : "unavailable";

    const ordered = evidence.sort((left, right) => {
      return Date.parse(right.eventAt ?? "") - Date.parse(left.eventAt ?? "");
    });

    return {
      changes: ordered.slice(0, query.limit),
      sourceState,
      limitations: [...new Set(limitations)]
    };
  }

  async getRecentWorkflowRuns(
    service: ServiceDefinition,
    query: GitHubWorkflowRunsQuery
  ): Promise<GitHubWorkflowRunsResult> {
    const url = new URL(githubRepositoryBase(service) + "/actions/runs");
    url.searchParams.set("per_page", "100");
    url.searchParams.set("created", query.from + ".." + query.to);

    try {
      const raw = await this.cache.getOrLoad(
        url.toString(),
        GITHUB_CACHE_TTL_MS,
        () => this.http.getJson(url.toString(), GITHUB_HEADERS)
      );
      const parsed = GitHubWorkflowRunsEnvelopeSchema.safeParse(raw);

      if (!parsed.success) {
        return {
          workflowRuns: [],
          totalCount: 0,
          sourceState: "unavailable",
          limitations: [
            "GitHub Actions workflow runs response did not match the expected schema."
          ]
        };
      }

      const limitations: string[] = [];
      const workflowRuns = parsed.data.workflow_runs.flatMap((run) => {
        const createdAt = normalizeTimestamp(run.created_at);
        const updatedAt = normalizeTimestamp(run.updated_at);

        if (!createdAt || !updatedAt) {
          limitations.push(
            "A GitHub Actions workflow run with invalid timestamps was omitted."
          );
          return [];
        }
        if (!withinWindow(createdAt, query)) return [];

        const name =
          truncate(run.name, 180) ??
          truncate(run.display_title, 180) ??
          truncate(run.path?.split("/").at(-1), 180) ??
          "Workflow run " + run.id;

        return [{
          runId: run.id,
          name,
          event: run.event,
          status: run.status,
          conclusion: run.conclusion ?? null,
          headBranch: run.head_branch ?? null,
          headSha: run.head_sha,
          createdAt,
          updatedAt,
          url: run.html_url
        }];
      });

      workflowRuns.sort(
        (left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt)
      );

      if (parsed.data.workflow_runs.length === 100) {
        limitations.push(
          "Only the first 100 matching GitHub Actions workflow runs were inspected."
        );
      }

      return {
        workflowRuns: workflowRuns.slice(0, query.limit),
        totalCount: parsed.data.total_count,
        sourceState: "available",
        limitations: [...new Set(limitations)]
      };
    } catch (error) {
      return {
        workflowRuns: [],
        totalCount: 0,
        sourceState: "unavailable",
        limitations: [
          "GitHub Actions workflow runs request failed (" +
          errorLabel(error) + ")."
        ]
      };
    }
  }
}
