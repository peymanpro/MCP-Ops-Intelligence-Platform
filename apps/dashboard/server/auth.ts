import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

const COOKIE_NAME = "opscontext_session";
const SESSION_SECONDS = 8 * 60 * 60;

export type DashboardRequest = IncomingMessage & { body?: unknown };

export function sendJson(response: ServerResponse, status: number, value: unknown): void {
  response.statusCode = status;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.setHeader("cache-control", "no-store, max-age=0");
  response.setHeader("x-content-type-options", "nosniff");
  response.end(JSON.stringify(value));
}

function headerValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function sameOriginRequest(request: DashboardRequest): boolean {
  const origin = headerValue(request.headers.origin);
  const host = headerValue(request.headers.host);
  if (!origin || !host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export async function readJsonBody(request: DashboardRequest): Promise<unknown> {
  const body = request.body;
  if (body !== undefined) {
    if (typeof body === "string") return JSON.parse(body);
    if (Buffer.isBuffer(body)) return JSON.parse(body.toString("utf8"));
    return body;
  }

  let raw = "";
  for await (const chunk of request) {
    raw += Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
    if (raw.length > 16_384) throw new Error("Request body is too large");
  }
  return raw ? JSON.parse(raw) : {};
}

export function dashboardAuthConfigured(): boolean {
  return Boolean(
    process.env.OPSCONTEXT_DASHBOARD_PASSWORD &&
    process.env.OPSCONTEXT_DASHBOARD_PASSWORD.length >= 16 &&
    process.env.OPSCONTEXT_DASHBOARD_SESSION_SECRET &&
    process.env.OPSCONTEXT_DASHBOARD_SESSION_SECRET.length >= 32
  );
}

function sessionSignature(expiresAt: string): string {
  const secret = process.env.OPSCONTEXT_DASHBOARD_SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("Dashboard session signing is not configured");
  return createHmac("sha256", secret).update(expiresAt).digest("base64url");
}

export function setDashboardSession(response: ServerResponse, request: DashboardRequest): void {
  const expiresAt = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
  const token = expiresAt + "." + sessionSignature(expiresAt);
  const proto = headerValue(request.headers["x-forwarded-proto"]);
  const secure = proto === "https" || Boolean((request.socket as { encrypted?: boolean }).encrypted);
  const cookie = `${COOKIE_NAME}=${token}; Path=/api/dashboard; HttpOnly; SameSite=Strict; Max-Age=${SESSION_SECONDS}${secure ? "; Secure" : ""}`;
  response.setHeader("set-cookie", cookie);
}

export function clearDashboardSession(response: ServerResponse, request: DashboardRequest): void {
  const proto = headerValue(request.headers["x-forwarded-proto"]);
  const secure = proto === "https" || Boolean((request.socket as { encrypted?: boolean }).encrypted);
  response.setHeader(
    "set-cookie",
    `${COOKIE_NAME}=; Path=/api/dashboard; HttpOnly; SameSite=Strict; Max-Age=0${secure ? "; Secure" : ""}`
  );
}

export function hasDashboardSession(request: DashboardRequest): boolean {
  const cookieHeader = headerValue(request.headers.cookie) ?? "";
  const cookie = cookieHeader.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(COOKIE_NAME + "="));
  if (!cookie) return false;

  const token = cookie.slice(COOKIE_NAME.length + 1);
  const separator = token.indexOf(".");
  if (separator <= 0) return false;
  const expiresAt = token.slice(0, separator);
  const supplied = token.slice(separator + 1);
  const expiry = Number(expiresAt);
  if (!Number.isSafeInteger(expiry) || expiry <= Math.floor(Date.now() / 1000)) return false;

  try {
    const expected = Buffer.from(sessionSignature(expiresAt));
    const actual = Buffer.from(supplied);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function passwordMatches(supplied: string): boolean {
  const configured = process.env.OPSCONTEXT_DASHBOARD_PASSWORD;
  if (!configured || configured.length < 16) return false;
  const expected = createHash("sha256").update(configured).digest();
  const actual = createHash("sha256").update(supplied).digest();
  return timingSafeEqual(expected, actual);
}
