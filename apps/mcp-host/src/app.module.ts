import { Module } from "@nestjs/common";
import { AppController } from "./app.controller.js";
import { McpService } from "./mcp.service.js";
import { ApiKeyGuard } from "./security/api-key.guard.js";
import { ToolAuthorizationGuard } from "./security/tool-authorization.guard.js";
import { RateLimitGuard } from "./security/rate-limit.guard.js";
import { AuditInterceptor } from "./security/audit.interceptor.js";

@Module({
  controllers: [AppController],
  providers: [McpService, ApiKeyGuard, ToolAuthorizationGuard, RateLimitGuard, AuditInterceptor]
})
export class AppModule {}