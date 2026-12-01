import {
  Body, Controller, Get, Param, Post, BadRequestException, UseGuards,
  ServiceUnavailableException, Inject
} from "@nestjs/common";
import { z } from "zod";
import {
  IncidentBriefOutputSchema,
  type IncidentBriefOutput
} from "./incident-intelligence/incident-brief.schema.js";
import { McpService } from "./mcp.service.js";
import { IncidentIntelligenceService } from "./incident-intelligence/incident-intelligence.service.js";
import { ApiKeyGuard } from "./security/api-key.guard.js";
import { ToolAuthorizationGuard } from "./security/tool-authorization.guard.js";
import { RateLimitGuard } from "./security/rate-limit.guard.js";
import { IncidentToolAuthorizationGuard } from "./incident-intelligence/incident-tool-authorization.guard.js";

const callSchema = z.object({ arguments: z.record(z.string(), z.unknown()).default({}) }).strict();
const incidentRequestSchema = z.object({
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

  @Post("incidents/brief")
  @UseGuards(ApiKeyGuard, IncidentToolAuthorizationGuard, RateLimitGuard)
  async getIncidentBrief(@Body() body: unknown) {
    const parsed = incidentRequestSchema.safeParse(body ?? {});
    if (!parsed.success) throw new BadRequestException("Invalid incident brief request");
    const brief = await this.collectIncidentBrief(parsed.data.serviceId, parsed.data.lookbackHours);
    return { brief };
  }

  @Post("incidents/analyze")
  @UseGuards(ApiKeyGuard, IncidentToolAuthorizationGuard, RateLimitGuard)
  async analyzeIncident(@Body() body: unknown) {
    const parsed = incidentRequestSchema.safeParse(body ?? {});
    if (!parsed.success) throw new BadRequestException("Invalid incident analysis request");
    const brief = await this.collectIncidentBrief(parsed.data.serviceId, parsed.data.lookbackHours);
    const analysis = await this.incidentIntelligence.analyze(brief);
    return { brief, analysis };
  }

  private async collectIncidentBrief(serviceId: string, lookbackHours: number): Promise<IncidentBriefOutput> {
    const result = await this.mcp.callTool("build_incident_brief", {
      serviceId,
      lookbackHours
    });
    if (result.isError) {
      throw new ServiceUnavailableException("MCP incident evidence collection failed");
    }
    const brief = IncidentBriefOutputSchema.safeParse(result.structuredContent);
    if (!brief.success) {
      throw new ServiceUnavailableException("MCP server returned an invalid incident brief");
    }
    return brief.data;
  }
}
