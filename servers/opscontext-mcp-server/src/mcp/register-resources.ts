import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";

import { McpServer, ResourceTemplate } from "@modelcontextprotocol/server";

import { ServiceNotFoundError } from "../application/ops-context-service.js";
import { ServiceIdSchema } from "../application/schemas.js";
import type { ServiceCatalog } from "../domain/service.js";

async function readRunbook(
  runbooksDirectory: string,
  relativePath: string
): Promise<string> {
  const root = await realpath(runbooksDirectory);
  const target = await realpath(join(root, relativePath));
  const relativeTarget = relative(root, target);

  if (
    relativeTarget.length === 0 ||
    relativeTarget === ".." ||
    relativeTarget.startsWith(".." + sep) ||
    isAbsolute(relativeTarget)
  ) {
    throw new Error("Runbook path resolved outside the configured runbooks directory.");
  }

  const metadata = await stat(target);
  if (!metadata.isFile()) {
    throw new Error("Configured runbook is not a regular file.");
  }

  return readFile(target, "utf8");
}

export function registerOpsContextResources(
  server: McpServer,
  catalog: ServiceCatalog,
  runbooksDirectory: string
): void {
  server.registerResource(
    "service-catalog",
    "opscontext://catalog/services",
    {
      title: "Configured service catalog",
      description: "Operator-configured services and their connected evidence providers.",
      mimeType: "application/json"
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(
            {
              services: catalog.list().map((service) => ({
                id: service.id,
                name: service.name,
                description: service.description,
                sources: ["statuspage", "github"]
              }))
            },
            null,
            2
          )
        }
      ]
    })
  );

  const runbookTemplate = new ResourceTemplate(
    "opscontext://runbooks/{serviceId}",
    {
      list: async () => ({
        resources: catalog.list().map((service) => ({
          uri: "opscontext://runbooks/" + service.id,
          name: service.name + " runbook",
          description: "Operator-maintained investigation guidance for " + service.name,
          mimeType: "text/markdown"
        }))
      })
    }
  );

  server.registerResource(
    "service-runbook",
    runbookTemplate,
    {
      title: "Service runbook",
      description: "Read the runbook for a configured service.",
      mimeType: "text/markdown"
    },
    async (uri, variables) => {
      const serviceId = ServiceIdSchema.parse(variables.serviceId);
      const service = catalog.getById(serviceId);
      if (!service) throw new ServiceNotFoundError(serviceId);

      const content = await readRunbook(
        runbooksDirectory,
        service.runbookPath
      );

      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "text/markdown",
            text: content
          }
        ]
      };
    }
  );
}
