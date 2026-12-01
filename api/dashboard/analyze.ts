import {
  hasDashboardSession, readJsonBody, sameOriginRequest, sendJson,
  type DashboardRequest
} from "../../apps/dashboard/server/auth.js";
import type { ServerResponse } from "node:http";

export default async function handler(request: DashboardRequest, response: ServerResponse) {
  if (request.method !== "POST") {
    response.setHeader("allow", "POST");
    return sendJson(response, 405, { message: "Method not allowed." });
  }
  if (!sameOriginRequest(request)) {
    return sendJson(response, 403, { message: "Cross-origin request rejected." });
  }
  if (!hasDashboardSession(request)) {
    return sendJson(response, 401, { message: "Your session has expired. Sign in again." });
  }

  const apiKey = process.env.OPSCONTEXT_API_KEY;
  if (!apiKey || apiKey.length < 32) {
    return sendJson(response, 503, { message: "The operations Host is not configured." });
  }

  let body: unknown;
  try { body = await readJsonBody(request); }
  catch { return sendJson(response, 400, { message: "Invalid request body." }); }

  const input = typeof body === "object" && body !== null
    ? body as { serviceId?: unknown; lookbackHours?: unknown }
    : {};
  if (
    typeof input.serviceId !== "string" ||
    !/^[a-z0-9][a-z0-9-]{1,39}$/.test(input.serviceId) ||
    !Number.isInteger(input.lookbackHours) ||
    typeof input.lookbackHours !== "number" ||
    input.lookbackHours < 1 ||
    input.lookbackHours > 168
  ) {
    return sendJson(response, 400, { message: "Invalid service ID or lookback window." });
  }

  const configuredBase = process.env.OPSCONTEXT_HOST_API_URL;
  const vercelHost = process.env.VERCEL_URL;
  const requestHost = request.headers.host;
  const host = vercelHost || requestHost;
  if (!configuredBase && !host) {
    return sendJson(response, 503, { message: "Host API URL is not configured." });
  }

  let target: URL;
  try {
    const base = new URL(configuredBase || `https://${host}/api/host`);
    const localHttp = base.hostname === "localhost" || base.hostname === "127.0.0.1";
    if (base.protocol !== "https:" && !localHttp) {
      return sendJson(response, 503, { message: "Host API must use HTTPS." });
    }
    if (base.username || base.password || base.search || base.hash) {
      return sendJson(response, 503, { message: "Invalid Host API URL configuration." });
    }
    base.pathname = base.pathname.replace(/\/+$/, "") + "/";
    const llmConfigured = Boolean(
      process.env.OPSCONTEXT_LLM_BASE_URL?.trim() &&
      process.env.OPSCONTEXT_LLM_MODEL?.trim()
    );
    target = new URL(llmConfigured ? "incidents/analyze" : "incidents/brief", base);
  } catch {
    return sendJson(response, 503, { message: "Invalid Host API URL configuration." });
  }

  try {
    const upstream = await fetch(target, {
      method: "POST",
      headers: {
        authorization: "Bearer " + apiKey,
        "content-type": "application/json",
        accept: "application/json"
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(55_000),
      cache: "no-store"
    });
    const text = await upstream.text();
    if (!upstream.ok) {
      const status = upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502;
      return sendJson(response, status, {
        message: status === 401 ? "Host authentication failed." :
          status === 403 ? "The requested MCP tool is not allowed." :
          "The operations Host could not complete the analysis.",
        upstreamStatus: upstream.status
      });
    }
    let payload: unknown;
    try { payload = JSON.parse(text); }
    catch { return sendJson(response, 502, { message: "The operations Host returned invalid JSON." }); }
    const record = typeof payload === "object" && payload !== null
      ? payload as Record<string, unknown>
      : {};
    const llmConfigured = Boolean(
      process.env.OPSCONTEXT_LLM_BASE_URL?.trim() &&
      process.env.OPSCONTEXT_LLM_MODEL?.trim()
    );
    return sendJson(response, 200, {
      ...record,
      analysis: llmConfigured ? record.analysis ?? null : null,
      analysisStatus: llmConfigured ? "available" : "not_configured"
    });
  } catch {
    return sendJson(response, 502, { message: "The operations Host could not be reached." });
  }
}
