import { z } from "zod";

const configSchema = z.object({
  port: z.coerce.number().int().min(1).max(65535).default(3001),
  mcpServerUrl: z.string().url().optional()
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = configSchema.safeParse({
    port: env.PORT,
    mcpServerUrl: env.OPSCONTEXT_MCP_SERVER_URL
  });

  if (!parsed.success) {
    throw new Error("Invalid host configuration");
  }

  return parsed.data;
}