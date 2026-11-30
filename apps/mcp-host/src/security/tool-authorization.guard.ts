import { ForbiddenException, Injectable } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";

@Injectable()
export class ToolAuthorizationGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ params: { name?: string } }>();
    const requestedTool = request.params.name;
    const allowed = (process.env.OPSCONTEXT_TOOL_ALLOWLIST ?? "")
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean);

    if (!requestedTool || !allowed.includes(requestedTool)) {
      throw new ForbiddenException("Tool is not allowed by host policy");
    }
    return true;
  }
}
