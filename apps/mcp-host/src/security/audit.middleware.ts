import { Injectable, Logger } from "@nestjs/common";
import type { NestMiddleware } from "@nestjs/common";
import { randomUUID } from "node:crypto";

type RequestLike = { method: string; originalUrl?: string; url?: string; actorId?: string; params?: { name?: string } };
type ResponseLike = { statusCode: number; on(event: "finish", listener: () => void): void };

@Injectable()
export class AuditMiddleware implements NestMiddleware {
  private readonly logger = new Logger("OpsContextAudit");

  use(request: RequestLike, response: ResponseLike, next: () => void): void {
    const requestId = randomUUID();
    const startedAt = Date.now();
    response.on("finish", () => {
      this.logger.log(JSON.stringify({
        event: "tool_api_request",
        requestId,
        actorId: request.actorId ?? "anonymous",
        method: request.method,
        route: (request.originalUrl ?? request.url ?? "").split("?")[0],
        toolName: request.params?.name ?? null,
        outcome: response.statusCode < 400 ? "success" : "failure",
        statusCode: response.statusCode,
        durationMs: Date.now() - startedAt
      }));
    });
    next();
  }
}
