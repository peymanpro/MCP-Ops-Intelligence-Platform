# MCP Ops Intelligence Platform — NestJS MCP Host

NestJS application acting as the trusted backend boundary between clients and the MCP Server.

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
- `POST /incidents/analyze` — authenticated LLM-assisted analysis. Body: `{"serviceId":"payments-api","lookbackHours":24}`. Requires `build_incident_brief` in the tool allowlist and returns both the source evidence brief and its analysis.

### LLM provider configuration

Set `OPSCONTEXT_LLM_BASE_URL` to an OpenAI-compatible API base URL (for example, `https://api.openai.com/v1`) and `OPSCONTEXT_LLM_MODEL` to the provider model identifier. `OPSCONTEXT_LLM_API_KEY` is optional for local providers and must be stored as a server-side secret when used. `OPSCONTEXT_LLM_TIMEOUT_MS` defaults to `20000` and accepts values from `1000` to `60000`.

The analysis validates its output schema and rejects any finding or action that cites an evidence ID absent from the collected brief. This is a traceability control, not a mathematical guarantee that every natural-language statement is true; clients should retain the returned evidence and limitations.

Missing auth configuration fails closed. The in-memory rate limiter is single-process only; see [the security baseline](../../docs/security/host-security.md) before deploying multiple Host instances.

The Host orchestrates evidence collection and LLM analysis server-side; provider credentials are never returned to browser clients.

## Incident endpoints

- `POST /incidents/brief` collects and validates the source-backed MCP incident brief. It does not require an LLM provider.
- `POST /incidents/analyze` collects the same brief and adds schema-validated LLM findings, recommended actions, uncertainty and confidence.

Both routes require Host bearer authentication and `build_incident_brief` in `OPSCONTEXT_TOOL_ALLOWLIST`. Evidence-only mode is useful when an LLM provider is not configured; no claims about model analysis are presented in that mode.
