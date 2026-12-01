import { Body, Controller, Get, Param, Post, BadRequestException, UseGuards, ServiceUnavailableException, Inject } from "@nestjs/common";
import { z } from "zod";
import { IncidentBriefOutputSchema } from "./incident-intelligence/incident-brief.schema.js";
import { McpService } from "./mcp.service.js";
import { IncidentIntelligenceService } from "./incident-intelligence/incident-intelligence.service.js";
import { ApiKeyGuard } from "./security/api-key.guard.js";
import { ToolAuthorizationGuard } from "./security/tool-authorization.guard.js";
import { RateLimitGuard } from "./security/rate-limit.guard.js";
import { IncidentToolAuthorizationGuard } from "./incident-intelligence/incident-tool-authorization.guard.js";

const callSchema = z.object({ arguments: z.record(z.string(), z.unknown()).default({}) }).strict();
const analyzeSchema = z.object({
  serviceId: z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/),
  lookbackHours: z.number().int().min(1).max(168).default(24)
}).strict();

@Controller()
export class AppController {
  constructor(
    @Inject(McpService) private readonly mcp: McpService,
    @Inject(IncidentIntelligenceService) private readonly incidentIntelligence: IncidentIntelligenceService
  ) {}

  @Get("health")
  health() { return { status: "ok", service: "opscontext-mcp-host" }; }

  @Get("mcp/tools")
  @UseGuards(ApiKeyGuard, RateLimitGuard)
  listTools() { return this.mcp.listTools(); }

  @Post("mcp/tools/:name/call")
  @UseGuards(ApiKeyGuard, ToolAuthorizationGuard, RateLimitGuard)
  callTool(@Param("name") name: string, @Body() body: unknown) {
    const parsed = callSchema.safeParse(body ?? {});
    if (!parsed.success) throw new BadRequestException("Invalid tool call payload");
    return this.mcp.callTool(name, parsed.data.arguments);
  }

  @Post("incidents/analyze")
  @UseGuards(ApiKeyGuard, IncidentToolAuthorizationGuard, RateLimitGuard)
  async analyzeIncident(@Body() body: unknown) {
    const parsed = analyzeSchema.safeParse(body ?? {});
    if (!parsed.success) throw new BadRequestException("Invalid incident analysis request");
    const result = await this.mcp.callTool("build_incident_brief", {
      serviceId: parsed.data.serviceId,
      lookbackHours: parsed.data.lookbackHours
    });
    if (result.isError) throw new ServiceUnavailableException("MCP incident evidence collection failed");
    const brief = IncidentBriefOutputSchema.safeParse(result.structuredContent);
    if (!brief.success) throw new ServiceUnavailableException("MCP server returned an invalid incident brief");
    const analysis = await this.incidentIntelligence.analyze(brief.data);
    return { brief: brief.data, analysis };
  }
}
