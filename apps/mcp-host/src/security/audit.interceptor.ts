import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor
} from "@nestjs/common";
import { catchError, Observable, tap, throwError } from "rxjs";
import { randomUUID } from "node:crypto";

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger("OpsContextAudit");

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{
      method: string;
      url: string;
      actorId?: string;
      params?: { name?: string };
      headers?: Record<string, string | string[] | undefined>;
    }>();
    const response = context.switchToHttp().getResponse<{ statusCode: number }>();
    const requestId = randomUUID();
    const startedAt = Date.now();
    const record = (outcome: "success" | "failure") => this.logger.log(JSON.stringify({
      event: "tool_api_request",
      requestId,
      actorId: request.actorId ?? "anonymous",
      method: request.method,
      route: request.url?.split("?")[0],
      toolName: request.params?.name ?? null,
      outcome,
      statusCode: response.statusCode,
      durationMs: Date.now() - startedAt
    }));

    return next.handle().pipe(
      tap(() => record("success")),
      catchError((error: unknown) => {
        record("failure");
        return throwError(() => error);
      })
    );
  }
}
