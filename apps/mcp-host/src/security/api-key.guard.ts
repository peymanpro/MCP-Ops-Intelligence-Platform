import { createHash, timingSafeEqual } from "node:crypto";
import { Injectable,
  ServiceUnavailableException,
  UnauthorizedException
} from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";

@Injectable()
export class ApiKeyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const configuredKey = process.env.OPSCONTEXT_API_KEY;
    if (!configuredKey || configuredKey.length < 32) {
      throw new ServiceUnavailableException("Host authentication is not configured");
    }

    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      actorId?: string;
    }>();
    const header = request.headers.authorization;
    const supplied = typeof header === "string" && header.startsWith("Bearer ")
      ? header.slice(7)
      : "";

    const expectedDigest = createHash("sha256").update(configuredKey).digest();
    const suppliedDigest = createHash("sha256").update(supplied).digest();
    if (!supplied || !timingSafeEqual(expectedDigest, suppliedDigest)) {
      throw new UnauthorizedException("Invalid bearer token");
    }

    request.actorId = createHash("sha256").update(configuredKey).digest("hex").slice(0, 12);
    return true;
  }
}
