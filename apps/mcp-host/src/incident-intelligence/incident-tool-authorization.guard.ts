import { ForbiddenException, Injectable } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";

@Injectable()
export class IncidentToolAuthorizationGuard implements CanActivate {
  canActivate(_context: ExecutionContext): boolean {
    const allowed = (process.env.OPSCONTEXT_TOOL_ALLOWLIST ?? "")
      .split(",").map((item) => item.trim()).filter(Boolean);
    if (!allowed.includes("build_incident_brief")) {
      throw new ForbiddenException("Incident analysis requires build_incident_brief in the tool allowlist");
    }
    return true;
  }
}
