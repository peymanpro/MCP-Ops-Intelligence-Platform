import { afterEach, describe, expect, it } from "vitest";
import type { ServerResponse } from "node:http";
import {
  hasDashboardSession,
  sameOriginRequest,
  setDashboardSession,
  type DashboardRequest
} from "./auth";

const previous = {
  secret: process.env.OPSCONTEXT_DASHBOARD_SESSION_SECRET
};

function request(headers: Record<string, string> = {}): DashboardRequest {
  return {
    headers: {
      host: "opscontext.local",
      "x-forwarded-proto": "https",
      ...headers
    },
    socket: { encrypted: false }
  } as unknown as DashboardRequest;
}

function response() {
  const values = new Map<string, string>();
  const target = {
    setHeader(name: string, value: string) {
      values.set(name.toLowerCase(), value);
      return target;
    }
  } as unknown as ServerResponse;
  return { target, values };
}

afterEach(() => {
  if (previous.secret === undefined) delete process.env.OPSCONTEXT_DASHBOARD_SESSION_SECRET;
  else process.env.OPSCONTEXT_DASHBOARD_SESSION_SECRET = previous.secret;
});

describe("dashboard session security", () => {
  it("issues an HttpOnly, SameSite=Strict, signed session accepted by the verifier", () => {
    process.env.OPSCONTEXT_DASHBOARD_SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
    const req = request();
    const res = response();

    setDashboardSession(res.target, req);

    const cookie = res.values.get("set-cookie");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Secure");
    req.headers.cookie = cookie!.split(";")[0];
    expect(hasDashboardSession(req)).toBe(true);
  });

  it("rejects a modified session signature", () => {
    process.env.OPSCONTEXT_DASHBOARD_SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
    const req = request();
    const res = response();
    setDashboardSession(res.target, req);

    const cookie = res.values.get("set-cookie")!.split(";")[0];
    const [name, token] = cookie.split("=");
    req.headers.cookie = name + "=" + token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
    expect(hasDashboardSession(req)).toBe(false);
  });

  it("requires a same-origin Origin header for browser POST requests", () => {
    expect(sameOriginRequest(request({ origin: "https://opscontext.local" }))).toBe(true);
    expect(sameOriginRequest(request({ origin: "https://attacker.example" }))).toBe(false);
    expect(sameOriginRequest(request())).toBe(false);
  });
});