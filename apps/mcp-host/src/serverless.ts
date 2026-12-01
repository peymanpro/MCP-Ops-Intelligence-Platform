import "reflect-metadata";
import type { IncomingMessage, ServerResponse } from "node:http";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";

type HostRequest = IncomingMessage & { url?: string };

let application: Promise<Awaited<ReturnType<typeof bootstrap>>> | undefined;

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: ["error", "warn"] });
  await app.init();
  return app;
}

/**
 * Vercel serverless adapter for the same NestJS Host used by the standalone
 * Node deployment. The external route prefix is removed before Express/Nest.
 */
export default async function handler(request: HostRequest, response: ServerResponse) {
  try {
    application ??= bootstrap().catch((error: unknown) => {
      application = undefined;
      throw error;
    });
    const app = await application;
    request.url = (request.url ?? "/").replace(/^\/api\/host(?=\/|\?|$)/, "") || "/";
    const expressHandler = app.getHttpAdapter().getInstance() as (
      req: IncomingMessage, res: ServerResponse
    ) => void;
    return expressHandler(request, response);
  } catch {
    response.statusCode = 503;
    response.setHeader("content-type", "application/json; charset=utf-8");
    response.end(JSON.stringify({ message: "OpsContext Host could not start." }));
  }
}
