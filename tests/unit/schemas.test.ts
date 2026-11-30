import { describe, expect, it } from "vitest";

import {
  BuildIncidentBriefInputSchema,
  GetRecentChangesInputSchema,
  GetRecentWorkflowRunsInputSchema,
  GetServiceHealthInputSchema
} from "../../src/application/schemas.js";

describe("MCP input schemas", () => {
  it("accepts a valid service health request", () => {
    expect(
      GetServiceHealthInputSchema.parse({ serviceId: "payments-api" })
    ).toEqual({ serviceId: "payments-api" });
  });

  it("rejects malformed service identifiers", () => {
    expect(
      GetServiceHealthInputSchema.safeParse({
        serviceId: "../payments-api"
      }).success
    ).toBe(false);
  });

  it("applies bounded defaults for recent changes", () => {
    expect(
      GetRecentChangesInputSchema.parse({
        serviceId: "payments-api"
      })
    ).toEqual({
      serviceId: "payments-api",
      lookbackHours: 24,
      limit: 10
    });
  });

  it("rejects lookback windows above seven days", () => {
    expect(
      GetRecentChangesInputSchema.safeParse({
        serviceId: "payments-api",
        lookbackHours: 168 * 2
      }).success
    ).toBe(false);
  });

  it("applies bounded defaults for recent workflow runs", () => {
    expect(
      GetRecentWorkflowRunsInputSchema.parse({
        serviceId: "payments-api"
      })
    ).toEqual({
      serviceId: "payments-api",
      lookbackHours: 24,
      limit: 10
    });
  });

  it("rejects workflow run limits above twenty", () => {
    expect(
      GetRecentWorkflowRunsInputSchema.safeParse({
        serviceId: "payments-api",
        limit: 21
      }).success
    ).toBe(false);
  });

  it("applies defaults to incident brief requests", () => {
    expect(
      BuildIncidentBriefInputSchema.parse({
        serviceId: "payments-api"
      })
    ).toEqual({
      serviceId: "payments-api",
      lookbackHours: 24,
      maxChanges: 10,
      maxWorkflowRuns: 10
    });
  });

  it("rejects incident brief workflow limits above twenty", () => {
    expect(
      BuildIncidentBriefInputSchema.safeParse({
        serviceId: "payments-api",
        maxWorkflowRuns: 21
      }).success
    ).toBe(false);
  });

  it("rejects unexpected tool arguments", () => {
    expect(
      GetServiceHealthInputSchema.safeParse({
        serviceId: "payments-api",
        url: "https://example.com"
      }).success
    ).toBe(false);
  });
});
