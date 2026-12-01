import type { ServerResponse } from "node:http";
import {
  clearDashboardSession, dashboardAuthConfigured, hasDashboardSession,
  passwordMatches, readJsonBody, sameOriginRequest, sendJson, setDashboardSession,
  type DashboardRequest
} from "../../apps/dashboard/server/auth.js";

export default async function handler(request: DashboardRequest, response: ServerResponse) {
  if (request.method === "GET") {
    if (!dashboardAuthConfigured()) {
      return sendJson(response, 503, { authenticated: false, message: "Dashboard authentication is not configured." });
    }
    return hasDashboardSession(request)
      ? sendJson(response, 200, { authenticated: true })
      : sendJson(response, 401, { authenticated: false });
  }

  if (request.method !== "POST" && request.method !== "DELETE") {
    response.setHeader("allow", "GET, POST, DELETE");
    return sendJson(response, 405, { message: "Method not allowed." });
  }
  if (!sameOriginRequest(request)) {
    return sendJson(response, 403, { message: "Cross-origin request rejected." });
  }
  if (!dashboardAuthConfigured()) {
    return sendJson(response, 503, { message: "Dashboard authentication is not configured." });
  }

  if (request.method === "DELETE") {
    clearDashboardSession(response, request);
    return sendJson(response, 200, { authenticated: false });
  }

  let body: unknown;
  try { body = await readJsonBody(request); }
  catch { return sendJson(response, 400, { message: "Invalid request body." }); }
  const password = typeof body === "object" && body !== null && "password" in body
    ? (body as { password?: unknown }).password
    : undefined;
  if (typeof password !== "string" || password.length > 512 || !passwordMatches(password)) {
    return sendJson(response, 401, { message: "Invalid dashboard credentials." });
  }

  setDashboardSession(response, request);
  return sendJson(response, 200, { authenticated: true });
}
