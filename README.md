<p align="center">
  <a href="public/opscontext-flow.svg">
    <img src="public/opscontext-flow.svg" alt="Architecture of MCP Ops Intelligence Platform: MCP clients, transports, evidence providers, NestJS Host, dashboard and traceable incident brief." width="100%" />
  </a>
</p>

# MCP Ops Intelligence Platform

**Evidence-first operational intelligence built with the Model Context Protocol (MCP), NestJS and React.**

[![CI](https://github.com/peymanpro/MCP-Ops-Intelligence-Platform/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/peymanpro/MCP-Ops-Intelligence-Platform/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

MCP Ops Intelligence Platform correlates public service-status information, GitHub repository activity and GitHub Actions workflow outcomes. It exposes normalized, traceable evidence through an MCP server and provides a secured NestJS Host and React operations dashboard for incident investigation.

The platform is designed to support investigation, not to manufacture certainty: a nearby commit is not proof of deployment, and temporal proximity is not proof of causation.

## Live deployment

| Surface | URL | Access |
| --- | --- | --- |
| Public MCP demo | [Interactive demo](https://opscontext-mcp-server.vercel.app/) | Public, read-only sample |
| Operations dashboard | [Open dashboard](https://opscontext-mcp-server.vercel.app/dashboard/) | Password-protected |
| Remote MCP endpoint | [`/api/mcp`](https://opscontext-mcp-server.vercel.app/api/mcp) | Public, read-only sample |
| Host health | [`/api/host/health`](https://opscontext-mcp-server.vercel.app/api/host/health) | Public health check |

The public MCP endpoint uses an operator-controlled demo registry and public upstream APIs. It does not expose arbitrary provider URLs or write operations.

The dashboard authenticates through a same-origin server-side BFF. The browser does not receive the Host API key and does not connect directly to the privileged Host or MCP endpoint.

## What is implemented

- **MCP Server:** local stdio and stateless Streamable HTTP transports; four tools, two resources and one prompt.
- **Evidence providers:** public Statuspage, GitHub releases and commits, and GitHub Actions workflow runs.
- **Reusable MCP Client:** a host-side connection wrapper around the official MCP TypeScript SDK.
- **NestJS MCP Host:** bearer authentication, tool allowlisting, schema validation, audit logging, rate limiting, service discovery and incident endpoints.
- **Incident brief:** evidence-only aggregation with independent provider status, completeness, source references, timestamps and limitations.
- **Incident analysis:** optional OpenAI-compatible LLM analysis with schema validation and evidence-ID traceability.
- **React operations dashboard:** authenticated incident investigation workspace with source coverage, completeness, metrics, findings, recommended actions, uncertainty, limitations and an evidence timeline.
- **Vercel deployment:** public MCP demo, serverless NestJS Host routes and dashboard BFF.

LLM analysis is an optional deployment capability. When provider settings are absent, the dashboard uses the evidence-only incident brief; it does not pretend that model analysis has run.

## Architecture

```text
                         MCP clients / MCP Inspector
                                    |
                         stdio or Streamable HTTP
                                    |
                         MCP Ops Intelligence
                                    |
              +---------------------+---------------------+
              |                                           |
        MCP Server                                  NestJS Host
              |                                  auth / allowlist / audit
       +------+------+                                     |
       |             |                              MCP Client wrapper
   Statuspage      GitHub                                  |
                     |                              Incident orchestration
                GitHub Actions                               |
       |             |                               Optional LLM analysis
       +------+------+                                     |
        Evidence normalization                              |
                 |                                         |
         Incident brief / evidence <------------------------+
                                                           |
                                                Dashboard server-side BFF
                                                           |
                                                 Authenticated React UI
```

The Host is a separate trust boundary from the public MCP demo. Host APIs require server-side bearer authentication (except the health endpoint); tool calls are restricted by an explicit allowlist. The dashboard BFF holds the Host credential on the server and forwards only authenticated, same-origin requests.

## MCP capabilities

### Tools

| Tool | Purpose |
| --- | --- |
| `get_service_health` | Read the configured service's public Statuspage status, components and unresolved incidents. |
| `get_recent_changes` | Read recent published GitHub releases and commits for the configured repository. |
| `get_recent_workflow_runs` | Read recent GitHub Actions workflow statuses and conclusions. |
| `build_incident_brief` | Combine Statuspage, GitHub and Actions signals into a time-bounded evidence brief. |

All tools are read-only and accept a configured `serviceId`, not an arbitrary URL.

### Resources

| URI | Purpose |
| --- | --- |
| `opscontext://catalog/services` | Enumerate configured services and available providers. |
| `opscontext://runbooks/{serviceId}` | Read the runbook associated with a configured service. |

### Prompt

| Prompt | Purpose |
| --- | --- |
| `incident_triage` | Guide an MCP host through an evidence-based investigation. |

### Host API

| Route | Access | Purpose |
| --- | --- | --- |
| `GET /health` | Public | Host process health. |
| `GET /mcp/tools` | Bearer-authenticated | Discover allowed MCP tools. |
| `POST /mcp/tools/:name/call` | Bearer-authenticated + allowlisted | Invoke a validated MCP tool. |
| `POST /incidents/brief` | Bearer-authenticated + allowlisted | Collect a validated evidence-only incident brief. |
| `POST /incidents/analyze` | Bearer-authenticated + allowlisted | Add optional schema-validated LLM findings to the brief. |

On Vercel, Host routes are mounted under `/api/host`. The dashboard BFF exposes `/api/dashboard/session` for login/session/logout and `POST /api/dashboard/analyze` for the authenticated investigation flow.

## Security and operational boundaries

- The public MCP demo is intentionally read-only and is not the authenticated Host API.
- Provider URLs and service identifiers come from operator-controlled configuration; tool input cannot supply an arbitrary URL.
- Dashboard sessions use HttpOnly, SameSite=Strict cookies signed with HMAC-SHA256.
- Mutating dashboard BFF requests require a same-origin `Origin` header.
- Host credentials and optional LLM provider keys remain server-side; never place them in browser-exposed `VITE_*` variables.
- Tool names are constrained by `OPSCONTEXT_TOOL_ALLOWLIST`; missing Host auth configuration fails closed.
- The demo and Host rate limiters are process-local. They are useful guardrails for this deployment, not distributed quotas. A multi-instance or multi-tenant production service should use shared rate-limit storage and platform-level protection.
- Evidence items distinguish provider event time (`eventAt`) from platform observation time (`observedAt`), and preserve source URLs and evidence IDs.
- LLM output is schema-validated and citations must reference evidence IDs in the source brief. This traceability control does not mathematically guarantee the truth of every generated sentence.

## Monorepo layout

```text
api/
  dashboard/                 # Same-origin session and analysis BFF routes
  host/                      # Explicit Vercel routes for the NestJS Host
  mcp.ts                     # Stateless Streamable HTTP MCP endpoint
apps/
  dashboard/                 # React + Vite operations dashboard
  mcp-host/                  # NestJS auth, MCP orchestration and incident analysis
packages/
  mcp-client/                # Reusable MCP client wrapper
servers/
  opscontext-mcp-server/     # MCP tools, resources, prompt and provider adapters
public/                      # Public demo, assets and favicon
docs/
  decisions/                 # Architecture decision records
  security/                  # Host security model
scripts/                     # Workspace and Vercel setup helpers
```

The `opscontext` package names, configuration prefix and MCP resource URI scheme are internal implementation identifiers; the public project name is **MCP Ops Intelligence Platform**.

## Technology

- TypeScript, Node.js and pnpm workspaces
- Official MCP TypeScript SDK v2
- NestJS Host and React 19 dashboard
- Vite, Zod v4 and Vitest
- Vercel Node.js Functions
- GitHub Actions CI

## Local development

Requirements: Node.js 24 and pnpm 10.

1. Install dependencies:

   `pnpm install`

2. Choose a service registry:

   **Public demo configuration (no API keys):**

   `cp servers/opscontext-mcp-server/config/services.demo.json servers/opscontext-mcp-server/config/services.json`

   **Your own configured services:**

   `cp servers/opscontext-mcp-server/config/services.example.json servers/opscontext-mcp-server/config/services.json`

   Edit the resulting file with public Statuspage and GitHub repository details. Service URLs are operator-controlled configuration and must not be supplied by an AI tool call.

3. Start the MCP server over stdio:

   `pnpm dev`

4. Run checks:

   ```bash
   pnpm typecheck
   pnpm test
   pnpm build
   ```

To inspect the local MCP server, run `pnpm inspect` after configuring the demo registry.

### Full dashboard and Host locally

The dashboard's server-side BFF routes are Vercel Functions. Use the Vercel development runtime rather than Vite alone to test the complete login → BFF → NestJS Host → MCP Server path:

```bash
pnpm install
pnpm dlx vercel dev
```

Configure the variables below in local Vercel environment settings or an uncommitted `.env.local` file. The Vite-only command `pnpm --filter @opscontext/dashboard dev` is intended for frontend styling and does not emulate the serverless API routes.

## Environment configuration

| Variable | Purpose |
| --- | --- |
| `OPSCONTEXT_CONFIG_PATH` | Optional path to the MCP service registry. |
| `OPSCONTEXT_RUNBOOKS_PATH` | Optional runbook directory. |
| `OPSCONTEXT_ALLOWED_HOSTS` | Optional Host/Origin allowlist for the public MCP HTTP endpoint. |
| `OPSCONTEXT_MCP_SERVER_URL` | Streamable HTTP endpoint used by the NestJS Host. |
| `OPSCONTEXT_API_KEY` | Host bearer credential; use a random secret of at least 32 characters. |
| `OPSCONTEXT_TOOL_ALLOWLIST` | Exact comma-separated MCP tool names permitted to the Host. |
| `OPSCONTEXT_DASHBOARD_PASSWORD` | Password for the dashboard's server-side login. |
| `OPSCONTEXT_DASHBOARD_SESSION_SECRET` | Random HMAC session-signing secret of at least 32 characters. |
| `OPSCONTEXT_LLM_BASE_URL` | Optional OpenAI-compatible provider base URL. |
| `OPSCONTEXT_LLM_MODEL` | Optional provider model identifier. |
| `OPSCONTEXT_LLM_API_KEY` | Optional provider key; server-side only. |
| `OPSCONTEXT_LLM_TIMEOUT_MS` | Optional LLM request timeout (default: 20000 ms). |

Use separate random values for the dashboard password, session secret and Host API key. Configure production secrets in Vercel Project Settings → Environment Variables. Never commit secrets or expose them through client-side build variables.

## Evidence interpretation

The incident brief queries Statuspage health, repository changes and workflow runs concurrently for the same lookback window. Each provider has an independent status (`statuspage`, `github`, `githubActions`). Completeness is reported as `complete`, `partial` or `unavailable` based on provider availability.

Each evidence item records:

- `eventAt` — the provider-reported event timestamp.
- `observedAt` — when the platform received the information.
- `source` and `kind` — the provider and evidence category.
- `url` — a source link for verification.

A repository commit does not prove that the commit was deployed. A successful CI workflow run is not proof of deployment or production health, and a failed workflow run is not proof that users are affected. The platform reports evidence, uncertainty and limitations; it does not invent a root cause.

## License

MIT
