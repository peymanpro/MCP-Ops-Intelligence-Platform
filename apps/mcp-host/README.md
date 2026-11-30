# OpsContext MCP Host

NestJS application acting as the trusted backend boundary between clients and the OpsContext MCP server.

## Responsibilities

- Own the HTTP API; browser clients never connect to the privileged MCP server directly.
- Manage the MCP client connection and its lifecycle.
- Expose discovered tools and validated tool-call requests.
- Enforce bearer authentication, tool allowlisting, per-process rate limiting, and structured audit logging.
- Keep server configuration and credentials on the host side.

## Run

Set `OPSCONTEXT_MCP_SERVER_URL` to the MCP server Streamable HTTP endpoint, `OPSCONTEXT_API_KEY` to a random secret of at least 32 characters, and `OPSCONTEXT_TOOL_ALLOWLIST` to the exact comma-separated tool names permitted for invocation. Optionally set `PORT` (default: `3001`) and `OPSCONTEXT_RATE_LIMIT_PER_MINUTE` (default: `60`).

```bash
pnpm install
pnpm --filter @opscontext/mcp-host dev
```

## API

- `GET /health` — public process health.
- `GET /mcp/tools` — authenticated tool discovery.
- `POST /mcp/tools/:name/call` — authenticated, allowlisted tool invocation with JSON body `{"arguments":{}}`.

Missing auth configuration fails closed. The in-memory rate limiter is single-process only; see [the security baseline](../../docs/security/host-security.md) before deploying multiple Host instances.

This vertical slice proves the Host → MCP Client → MCP Server boundary before adding LLM orchestration.