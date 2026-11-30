import { describe, expect, it, vi } from "vitest";

import { TtlCache } from "../../src/infrastructure/cache/ttl-cache.js";
import {
  HttpRequestError,
  JsonHttpClient
} from "../../src/infrastructure/http/json-http-client.js";

describe("JsonHttpClient", () => {
  it("retries a transient 503 when Retry-After is within the configured bound", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response("temporarily unavailable", {
          status: 503,
          headers: { "retry-after": "0" }
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ healthy: true }), {
          status: 200,
          headers: { "content-type": "application/json" }
        })
      );

    const client = new JsonHttpClient({
      fetchImpl,
      maxAttempts: 2,
      maxRetryDelayMs: 10
    });

    await expect(
      client.getJson("https://api.example.com/status")
    ).resolves.toEqual({ healthy: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("does not retry non-transient 404 responses", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("not found", { status: 404 })
    );
    const client = new JsonHttpClient({ fetchImpl, maxAttempts: 3 });

    await expect(
      client.getJson("https://api.example.com/missing")
    ).rejects.toBeInstanceOf(HttpRequestError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("rejects non-HTTPS URLs before making a request", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const client = new JsonHttpClient({ fetchImpl });

    await expect(client.getJson("http://example.com/data")).rejects.toThrow(
      "Only credential-free HTTPS URLs are allowed."
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("TtlCache", () => {
  it("coalesces concurrent loads and caches successful values", async () => {
    const cache = new TtlCache();
    let calls = 0;
    const loader = async () => {
      calls += 1;
      await Promise.resolve();
      return { value: 42 };
    };

    const [first, second] = await Promise.all([
      cache.getOrLoad("answer", 10_000, loader),
      cache.getOrLoad("answer", 10_000, loader)
    ]);
    const third = await cache.getOrLoad("answer", 10_000, loader);

    expect(first).toEqual({ value: 42 });
    expect(second).toEqual({ value: 42 });
    expect(third).toEqual({ value: 42 });
    expect(calls).toBe(1);
  });

  it("does not cache failed loads", async () => {
    const cache = new TtlCache();
    let calls = 0;

    await expect(
      cache.getOrLoad("failure", 10_000, async () => {
        calls += 1;
        throw new Error("failure");
      })
    ).rejects.toThrow("failure");

    await expect(
      cache.getOrLoad("failure", 10_000, async () => {
        calls += 1;
        return "recovered";
      })
    ).resolves.toBe("recovered");

    expect(calls).toBe(2);
  });
});
