import type { McpServer } from "@modelcontextprotocol/server";

import type { OpsContextService } from "../application/ops-context-service.js";
import {
  BuildIncidentBriefInputSchema,
  IncidentBriefOutputSchema,
  GetRecentChangesInputSchema,
  GetRecentWorkflowRunsInputSchema,
  GetServiceHealthInputSchema,
  RecentChangesOutputSchema,
  RecentWorkflowRunsOutputSchema,
  ServiceHealthOutputSchema
} from "../application/schemas.js";

function textResult(value: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(value, null, 2)
      }
    ]
  };
}

export function registerOpsContextTools(
  server: McpServer,
  application: OpsContextService
): void {
  server.registerTool(
    "get_service_health",
    {
      title: "Get service health",
      description:
        "Retrieve the configured service's public Statuspage status, components, and unresolved incidents.",
      inputSchema: GetServiceHealthInputSchema,
      outputSchema: ServiceHealthOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true
      }
    },
    async ({ serviceId }) => {
      const output = await application.getServiceHealth(serviceId);
      return {
        ...textResult(output),
        structuredContent: output
      };
    }
  );

  server.registerTool(
    "get_recent_changes",
    {
      title: "Get recent repository changes",
      description:
        "Retrieve recent published GitHub releases and commits for a configured service repository.",
      inputSchema: GetRecentChangesInputSchema,
      outputSchema: RecentChangesOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true
      }
    },
    async ({ serviceId, lookbackHours, limit }) => {
      const output = await application.getRecentChanges(
        serviceId,
        lookbackHours,
        limit
      );
      return {
        ...textResult(output),
        structuredContent: output
      };
    }
  );

  server.registerTool(
    "get_recent_workflow_runs",
    {
      title: "Get recent GitHub Actions runs",
      description:
        "Retrieve recent workflow execution status and conclusions for the configured public GitHub repository. A workflow run is CI evidence, not proof of deployment.",
      inputSchema: GetRecentWorkflowRunsInputSchema,
      outputSchema: RecentWorkflowRunsOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true
      }
    },
    async ({ serviceId, lookbackHours, limit }) => {
      const output = await application.getRecentWorkflowRuns(
        serviceId,
        lookbackHours,
        limit
      );
      return {
        ...textResult(output),
        structuredContent: output
      };
    }
  );

  server.registerTool(
    "build_incident_brief",
    {
      title: "Build incident brief",
      description:
        "Combine public Statuspage health, GitHub releases and commits, and recent GitHub Actions workflow runs into one time-bounded evidence brief. Does not infer causation or deployment.",
      inputSchema: BuildIncidentBriefInputSchema,
      outputSchema: IncidentBriefOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true
      }
    },
    async ({ serviceId, lookbackHours, maxChanges, maxWorkflowRuns }) => {
      const output = await application.buildIncidentBrief(
        serviceId,
        lookbackHours,
        maxChanges,
        maxWorkflowRuns
      );
      return {
        ...textResult(output),
        structuredContent: output
      };
    }
  );
}
