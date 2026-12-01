# OpsContext Operations Dashboard

A React operations console for evidence-first incident investigation. It calls the same-origin Dashboard BFF; the browser never receives the Host API key and never connects directly to the privileged MCP endpoint.

## Local development

Run the NestJS Host on port 3001 and configure its environment as described in [the Host README](../mcp-host/README.md). Then start the dashboard:

```bash
pnpm --filter @opscontext/dashboard dev
```

The Vite development server proxies `/api/dashboard` to port 3000 and `/api/host` to port 3001. The dashboard requires an authenticated session and a configured Host.

## Production

The Vercel build writes static assets to `public/dashboard`; open `/dashboard/`. Server-side endpoints provide:

- `GET|POST|DELETE /api/dashboard/session` — login, session validation and logout.
- `POST /api/dashboard/analyze` — same-origin authenticated BFF, forwarding to the Host with a server-only API key.
- `/api/host/*` — the NestJS Host running in a Vercel Node Function.

Set these Vercel environment variables:

| Variable | Requirement |
| --- | --- |
| `OPSCONTEXT_DASHBOARD_PASSWORD` | Required; at least 16 characters. Used only by the server-side login endpoint. |
| `OPSCONTEXT_DASHBOARD_SESSION_SECRET` | Required; at least 32 random characters for HMAC-signed sessions. |
| `OPSCONTEXT_API_KEY` | Required; at least 32 random characters. Never expose this to the browser. |
| `OPSCONTEXT_TOOL_ALLOWLIST` | Must include `build_incident_brief`. |
| `OPSCONTEXT_MCP_SERVER_URL` | Required; Streamable HTTP MCP endpoint URL. |
| `OPSCONTEXT_LLM_BASE_URL` | OpenAI-compatible provider base URL, ending in `/v1` when appropriate. |
| `OPSCONTEXT_LLM_MODEL` | Provider model identifier. |
| `OPSCONTEXT_LLM_API_KEY` | Optional server-side provider key; never put it in a `VITE_*` variable. |
| `OPSCONTEXT_LLM_TIMEOUT_MS` | Optional; defaults to 20000, range 1000–60000. |
| `OPSCONTEXT_HOST_API_URL` | Optional Host API base URL; defaults to the same deployment's `/api/host`. |

Use separate random values for the dashboard password, session signing secret, and Host API key. Configure secrets in Vercel Project Settings → Environment Variables, then redeploy. Do not commit them.

## Security model

- Session cookies are HttpOnly, SameSite=Strict, scoped to `/api/dashboard`, and signed with HMAC-SHA256.
- Mutating BFF requests require a same-origin `Origin` header.
- The Host API key is injected only by the server-side BFF.
- The Host still performs bearer authentication, tool allowlisting, rate limiting, schema validation and audit logging.
- The LLM only receives the incident brief; returned evidence IDs are checked against the source brief.
- The dashboard presents limitations and uncertainty instead of treating time proximity as proof of causation.

The Host's in-memory rate limiter is process-local. For multi-instance production use, replace it with a shared store and configure a platform-level quota/WAF.
