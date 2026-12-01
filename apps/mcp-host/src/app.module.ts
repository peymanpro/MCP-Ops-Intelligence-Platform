import { Module, RequestMethod } from "@nestjs/common";
import type { MiddlewareConsumer, NestModule } from "@nestjs/common";
import { AppController } from "./app.controller.js";
import { McpService } from "./mcp.service.js";
import { ApiKeyGuard } from "./security/api-key.guard.js";
import { ToolAuthorizationGuard } from "./security/tool-authorization.guard.js";
import { RateLimitGuard } from "./security/rate-limit.guard.js";
import { AuditMiddleware } from "./security/audit.middleware.js";
import { IncidentIntelligenceService } from "./incident-intelligence/incident-intelligence.service.js";
import { IncidentToolAuthorizationGuard } from "./incident-intelligence/incident-tool-authorization.guard.js";

@Module({
  controllers: [AppController],
  providers: [
    McpService,
    ApiKeyGuard,
    ToolAuthorizationGuard,
    RateLimitGuard,
    AuditMiddleware,
    IncidentIntelligenceService,
    IncidentToolAuthorizationGuard
  ]
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AuditMiddleware).forRoutes(
      { path: "mcp/tools", method: RequestMethod.GET },
      { path: "mcp/tools/:name/call", method: RequestMethod.POST },
      { path: "incidents/brief", method: RequestMethod.POST },
      { path: "incidents/analyze", method: RequestMethod.POST }
    );
  }
}
