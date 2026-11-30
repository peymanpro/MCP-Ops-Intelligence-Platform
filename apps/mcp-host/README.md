# OpsContext MCP Host

NestJS application acting as the trusted backend boundary between clients and the OpsContext MCP server.

## Responsibilities

- Own the HTTP API; browser clients never connect to the privileged MCP server directly.
- Manage the MCP client connection and its lifecycle.
- Expose discovered tools and validated tool-call requests.
- Keep server configuration on the host side.

## Run

Set `OPSCONTEXT_MCP_SERVER_URL` to the MCP server's Streamable HTTP endpoint and optionally set `PORT` (default: `3001`).

```bash
pnpm install
pnpm --filter @opscontext/mcp-host dev
```

## API

- `GET /health` — process health.
- `GET /mcp/tools` — list tools from the connected MCP server.
- `POST /mcp/tools/:name/call` — invoke a tool with JSON body `{"arguments":{}}`.

This first vertical slice proves the Host → MCP Client → MCP Server boundary before adding LLM orchestration.

**Security status:** development foundation only. Authentication, per-tool authorization, rate limiting, and audit logging are required before exposing this API to untrusted networks.
