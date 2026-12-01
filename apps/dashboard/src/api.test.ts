import { describe, expect, it } from "vitest";
import { formatTimestamp, isValidServiceId } from "./api";

describe("service identifier validation", () => {
  it("accepts configured lower-case service identifiers", () => {
    expect(isValidServiceId("github-platform")).toBe(true);
    expect(isValidServiceId("payments-api")).toBe(true);
  });

  it("rejects unsafe or invalid identifiers before the request", () => {
    expect(isValidServiceId("../secrets")).toBe(false);
    expect(isValidServiceId("UPPERCASE")).toBe(false);
    expect(isValidServiceId("a")).toBe(false);
    expect(isValidServiceId("")).toBe(false);
  });
});

describe("timestamp formatting", () => {
  it("handles absent and invalid provider timestamps", () => {
    expect(formatTimestamp(null)).toBe("Time not reported");
    expect(formatTimestamp("not-a-date")).toBe("Invalid timestamp");
  });

  it("formats valid ISO timestamps", () => {
    expect(formatTimestamp("2026-12-01T10:00:00.000Z")).not.toBe("Invalid timestamp");
  });
});