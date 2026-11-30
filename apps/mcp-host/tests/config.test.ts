import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

describe("loadConfig", () => {
  it("uses safe development defaults", () => {
    expect(loadConfig({})).toEqual({ port: 3001 });
  });

  it("parses the configured MCP endpoint and port", () => {
    expect(loadConfig({
      PORT: "4100",
      OPSCONTEXT_MCP_SERVER_URL: "http://localhost:3000/mcp"
    })).toEqual({
      port: 4100,
      mcpServerUrl: "http://localhost:3000/mcp"
    });
  });

  it("rejects invalid endpoints without exposing environment values", () => {
    expect(() => loadConfig({
      OPSCONTEXT_MCP_SERVER_URL: "not-a-url"
    })).toThrow("Invalid host configuration");
  });
});