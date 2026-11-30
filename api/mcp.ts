import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createMcpHandler,
  hostHeaderValidationResponse,
  originValidationResponse
} from "@modelcontextprotocol/server";

import { createOpsContextRuntime } from "../servers/opscontext-mcp-server/src/runtime/ops-context-runtime.js";
import { createOpsContextMcpServer } from "../servers/opscontext-mcp-server/src/mcp/server.js";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const runtimePromise = createOpsContextRuntime({
  configPath: resolve(
    process.env.OPSCONTEXT_CONFIG_PATH ??
      join(projectRoot, "servers", "opscontext-mcp-server", "config", "services.demo.json")
  ),
  runbooksDirectory: resolve(
    process.env.OPSCONTEXT_RUNBOOKS_PATH ??
      join(projectRoot, "servers", "opscontext-mcp-server", "runbooks")
  )
});

/**
 * The SDK creates a fresh MCP server for each HTTP exchange. No in-memory
 * MCP session is required, so invocations can move between Vercel instances.
 */
const mcpHandler = createMcpHandler(
  async () => createOpsContextMcpServer(await runtimePromise),
  {
    legacy: "stateless",
    maxRequestBodySize: 64 * 1024
  }
);

const REQUEST_WINDOW_MS = 60_000;
const REQUEST_LIMIT = 30;
const requestWindows = new Map<
  string,
  { count: number; resetAt: number }
>();

function hostnameFrom(value: string): string | undefined {
  try {
    const candidate = value.includes("://") ? value : "https://" + value;
    const url = new URL(candidate);
    if (
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    ) {
      return undefined;
    }
    return url.hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

function allowedHostnames(): string[] {
  const values = [
    process.env.VERCEL_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_BRANCH_URL,
    ...(process.env.OPSCONTEXT_ALLOWED_HOSTS ?? "").split(",")
  ];

  const hosts = new Set(
    values
      .filter((value): value is string => Boolean(value?.trim()))
      .map((value) => hostnameFrom(value.trim()))
      .filter((value): value is string => Boolean(value))
  );

  if (process.env.VERCEL_ENV !== "production") {
    hosts.add("localhost");
    hosts.add("127.0.0.1");
    hosts.add("[::1]");
  }

  return [...hosts];
}

/**
 * Best-effort per-instance burst limiting for the public demo. It is not a
 * distributed quota; Vercel's request layer remains the outer boundary.
 */
function rateLimitResponse(request: Request): Response | undefined {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const clientKey = (forwardedFor?.split(",")[0] ?? "unknown")
    .trim()
    .slice(0, 128);
  const now = Date.now();
  const current = requestWindows.get(clientKey);

  if (!current || current.resetAt <= now) {
    requestWindows.set(clientKey, {
      count: 1,
      resetAt: now + REQUEST_WINDOW_MS
    });
  } else {
    if (current.count >= REQUEST_LIMIT) {
      return Response.json(
        { error: "Demo request limit reached. Try again in a minute." },
        {
          status: 429,
          headers: {
            "retry-after": String(
              Math.max(1, Math.ceil((current.resetAt - now) / 1000))
            )
          }
        }
      );
    }
    current.count += 1;
  }

  if (requestWindows.size > 2_000) {
    for (const [key, value] of requestWindows) {
      if (value.resetAt <= now) requestWindows.delete(key);
    }
  }

  return undefined;
}

export default {
  async fetch(request: Request): Promise<Response> {
    const hosts = allowedHostnames();
    if (hosts.length === 0) {
      return Response.json(
        { error: "MCP endpoint host validation is not configured." },
        { status: 503 }
      );
    }

    const rejected =
      hostHeaderValidationResponse(request, hosts) ??
      originValidationResponse(request, hosts);
    if (rejected) return rejected;

    if (!["GET", "POST", "DELETE"].includes(request.method)) {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: { allow: "GET, POST, DELETE" }
      });
    }

    const limited = rateLimitResponse(request);
    if (limited) return limited;

    return mcpHandler.fetch(request);
  }
};
