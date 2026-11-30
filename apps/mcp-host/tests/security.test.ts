import { afterEach, describe, expect, it } from "vitest";
import { ApiKeyGuard } from "../src/security/api-key.guard.js";
import { ToolAuthorizationGuard } from "../src/security/tool-authorization.guard.js";
import { RateLimitGuard } from "../src/security/rate-limit.guard.js";

function context(request: Record<string, unknown>) {
  return { switchToHttp: () => ({ getRequest: () => request }) } as never;
}

const original = {
  key: process.env.OPSCONTEXT_API_KEY,
  allowlist: process.env.OPSCONTEXT_TOOL_ALLOWLIST,
  limit: process.env.OPSCONTEXT_RATE_LIMIT_PER_MINUTE
};

afterEach(() => {
  if (original.key === undefined) delete process.env.OPSCONTEXT_API_KEY;
  else process.env.OPSCONTEXT_API_KEY = original.key;
  if (original.allowlist === undefined) delete process.env.OPSCONTEXT_TOOL_ALLOWLIST;
  else process.env.OPSCONTEXT_TOOL_ALLOWLIST = original.allowlist;
  if (original.limit === undefined) delete process.env.OPSCONTEXT_RATE_LIMIT_PER_MINUTE;
  else process.env.OPSCONTEXT_RATE_LIMIT_PER_MINUTE = original.limit;
});

describe("Host security guards", () => {
  it("fails closed when the API key is not configured", () => {
    delete process.env.OPSCONTEXT_API_KEY;
    expect(() => new ApiKeyGuard().canActivate(context({ headers: {} }))).toThrow();
  });

  it("accepts a valid bearer key and assigns a pseudonymous actor", () => {
    process.env.OPSCONTEXT_API_KEY = "a".repeat(40);
    const request = { headers: { authorization: `Bearer ${process.env.OPSCONTEXT_API_KEY}` } };
    expect(new ApiKeyGuard().canActivate(context(request))).toBe(true);
    expect(request).toHaveProperty("actorId");
  });

  it("rejects a tool outside the explicit allowlist", () => {
    process.env.OPSCONTEXT_TOOL_ALLOWLIST = "get_service_health";
    expect(() => new ToolAuthorizationGuard().canActivate(context({ params: { name: "delete_everything" } }))).toThrow();
  });

  it("allows only explicitly listed tools", () => {
    process.env.OPSCONTEXT_TOOL_ALLOWLIST = "get_service_health, get_recent_changes";
    expect(new ToolAuthorizationGuard().canActivate(context({ params: { name: "get_recent_changes" } }))).toBe(true);
  });

  it("returns a rate-limit error after the configured request budget", () => {
    process.env.OPSCONTEXT_RATE_LIMIT_PER_MINUTE = "1";
    const guard = new RateLimitGuard();
    const req = { actorId: "actor", ip: "127.0.0.1" };
    expect(guard.canActivate(context(req))).toBe(true);
    expect(() => guard.canActivate(context(req))).toThrow();
  });
});