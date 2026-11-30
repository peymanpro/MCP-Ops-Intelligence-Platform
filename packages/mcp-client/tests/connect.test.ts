import { describe, expect, it } from "vitest";

import { connectToMcpServer } from "../src/index.js";

describe("connectToMcpServer", () => {
  it("rejects an invalid Streamable HTTP endpoint before opening a session", async () => {
    await expect(
      connectToMcpServer(
        { name: "opscontext-test", version: "0.1.0" },
        { transport: "http", url: "not-a-valid-url" },
      ),
    ).rejects.toThrow();
  });
});
