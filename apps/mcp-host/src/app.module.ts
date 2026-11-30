import { Module, RequestMethod } from "@nestjs/common";
import type { MiddlewareConsumer, NestModule } from "@nestjs/common";
import { AppController } from "./app.controller.js";
import { McpService } from "./mcp.service.js";
import { ApiKeyGuard } from "./security/api-key.guard.js";
import { ToolAuthorizationGuard } from "./security/tool-authorization.guard.js";
import { RateLimitGuard } from "./security/rate-limit.guard.js";
import { AuditMiddleware } from "./security/audit.middleware.js";

@Module({
  controllers: [AppController],
  providers: [McpService, ApiKeyGuard, ToolAuthorizationGuard, RateLimitGuard, AuditMiddleware]
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AuditMiddleware).forRoutes(
      { path: "mcp/tools", method: RequestMethod.GET },
      { path: "mcp/tools/:name/call", method: RequestMethod.POST }
    );
  }
}
