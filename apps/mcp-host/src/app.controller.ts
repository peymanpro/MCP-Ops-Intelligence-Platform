import {
  Body, Controller, Get, Param, Post, BadRequestException,
  UseGuards, UseInterceptors
} from "@nestjs/common";
import { z } from "zod";
import { McpService } from "./mcp.service.js";
import { ApiKeyGuard } from "./security/api-key.guard.js";
import { ToolAuthorizationGuard } from "./security/tool-authorization.guard.js";
import { RateLimitGuard } from "./security/rate-limit.guard.js";
import { AuditInterceptor } from "./security/audit.interceptor.js";

const callSchema = z.object({
  arguments: z.record(z.string(), z.unknown()).default({})
}).strict();

@Controller()
export class AppController {
  constructor(private readonly mcp: McpService) {}

  @Get("health")
  health() {
    return { status: "ok", service: "opscontext-mcp-host" };
  }

  @Get("mcp/tools")
  @UseGuards(ApiKeyGuard, RateLimitGuard)
  @UseInterceptors(AuditInterceptor)
  listTools() {
    return this.mcp.listTools();
  }

  @Post("mcp/tools/:name/call")
  @UseGuards(ApiKeyGuard, ToolAuthorizationGuard, RateLimitGuard)
  @UseInterceptors(AuditInterceptor)
  callTool(@Param("name") name: string, @Body() body: unknown) {
    const parsed = callSchema.safeParse(body ?? {});
    if (!parsed.success) throw new BadRequestException("Invalid tool call payload");
    return this.mcp.callTool(name, parsed.data.arguments);
  }
}