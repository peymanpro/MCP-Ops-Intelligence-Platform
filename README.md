# OpsContext MCP Server

[![CI](https://github.com/peymanpro/OpsContext-MCP-Server/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/peymanpro/OpsContext-MCP-Server/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

An evidence-first MCP server for operational incident triage.

OpsContext combines public service-status information, GitHub repository activity, and GitHub Actions workflow outcomes, then exposes normalized operational evidence to MCP-compatible hosts through a small, read-only interface.

**Project status:** Public preview. The initial implementation is complete and ready for hands-on evaluation. The server exposes four tools, two resources, and one prompt over MCP stdio.

## Why OpsContext?

During an incident, engineers often need to correlate information scattered across service-status pages and source repositories. OpsContext makes that context available to an AI application through the Model Context Protocol (MCP).

It does **not** diagnose an incident or establish causation. It returns traceable evidence, timestamps, source availability, and explicit limitations so an engineer or AI host can investigate responsibly.

## MCP capabilities

### Tools

| Tool | Purpose |
| --- | --- |
| `get_service_health` | Read the configured service's public Statuspage status, components, and unresolved incidents. |
| `get_recent_changes` | Read recent published GitHub releases and commits for the configured repository. |
| `get_recent_workflow_runs` | Read recent GitHub Actions workflow run statuses and conclusions for the configured repository. |
| `build_incident_brief` | Combine Statuspage health, GitHub releases and commits, and GitHub Actions runs into one time-bounded evidence brief. |

All tools are read-only and accept a configured `serviceId`, never an arbitrary URL.

### Resources

| URI | Purpose |
| --- | --- |
| `opscontext://catalog/services` | Enumerate configured services and available providers. |
| `opscontext://runbooks/{serviceId}` | Read the runbook associated with a configured service. |

### Prompt

| Prompt | Purpose |
| --- | --- |
| `incident_triage` | Guide the host model through an evidence-based investigation. |

The prompt does not execute tools itself. The MCP host and model decide when to read resources and call tools.

## Design principles

1. **Evidence before inference.** Every factual signal points to a source.
2. **Temporal proximity is not causation.** A recent commit is not proof of deployment or incident cause.
3. **Partial results are useful.** A provider failure must not discard evidence successfully retrieved from another provider.
4. **Bounded inputs.** Model-supplied identifiers are validated and resolved through an explicit service registry.
5. **Explicit provenance.** Provider event time and OpsContext observation time are represented separately.
6. **Protocol-first.** MCP capabilities are separate from application and provider logic.
7. **Read-only by default.** The server does not deploy code or modify external systems.

## Architecture

~~~text
MCP Host
   |
   | MCP over stdio
   v
MCP Server
   |-- Tools
   |-- Resources
   |-- Prompts
   |
Application Service
   |-- Service health
   |-- Recent changes
   |-- Incident brief (Statuspage + GitHub + Actions)
   |
Domain contracts
   |-- Service catalog
   |-- Evidence
   |-- Provider state
   |
Provider adapters
   |-- Public Statuspage API
   |-- GitHub REST API (releases, commits, Actions runs)
~~~

## Technology

- TypeScript
- Node.js 20+
- Official MCP TypeScript SDK v2
- Zod v4
- pnpm
- Vitest

The implementation follows the official [MCP TypeScript SDK v2 documentation](https://ts.sdk.modelcontextprotocol.io/v2/).

## Data sources

- [Atlassian Statuspage API](https://developer.status.atlassian.com/api) — public status summaries, component states, and unresolved incidents.
- [GitHub REST API](https://docs.github.com/en/rest) — public repository releases, commits, and Actions workflow runs.

The initial implementation uses public read-only endpoints. Private Statuspage pages and authenticated management APIs are out of scope.

## Setup

Requirements: Node.js 20 or newer and pnpm 10.

1. Install dependencies:

   `pnpm install`

2. Choose a service registry:

   **Run the public demo** (no API keys required):

   `cp config/services.demo.json config/services.json`

   The demo reads GitHub's public Statuspage feed and the public `github/docs` repository. It includes a dedicated runbook that explains the limits of this example.

   **Configure your own service:**

   `cp config/services.example.json config/services.json`

   Edit `config/services.json` and set a public Statuspage base URL and a public GitHub repository for each service. Statuspage base URLs must be HTTPS origins. The model never supplies these URLs.

3. Start the server:

   `pnpm dev`

For a compiled run:

- `pnpm build`
- `pnpm start`

The stdio transport reserves stdout for MCP messages. Startup diagnostics are written to stderr.

### Try it with MCP Inspector

With the demo registry copied to `config/services.json`, run:

```bash
pnpm inspect
```

This launches the official MCP Inspector, starts OpsContext over stdio, and opens a local browser UI. Select a tool and use `github-platform` as its `serviceId` to inspect the public demo data.

The Inspector currently requires Node.js 22.23.4+, 24.22.1+, or 26.12.1+. The OpsContext server itself supports Node.js 20+ when run without the Inspector.

### Environment variables

| Variable | Description |
| --- | --- |
| `OPSCONTEXT_CONFIG_PATH` | Optional path to the service registry JSON file. |
| `OPSCONTEXT_RUNBOOKS_PATH` | Optional path to the runbooks directory. |

## Development commands

- `pnpm typecheck` — TypeScript validation.
- `pnpm test` — unit and MCP protocol integration tests.
- `pnpm build` — compile the server into `dist/`.
- `pnpm check` — run typecheck, tests, and build.
- `pnpm inspect` — launch the MCP Inspector with the local stdio server.

## Security boundaries

- No arbitrary URL input from tools.
- Provider URLs are derived only from operator-controlled configuration.
- No write operations against providers.
- Public data sources do not require credentials.
- Provider-returned text is untrusted data and must never be treated as instructions.
- Runbook reads are restricted to configured Markdown filenames and checked against the resolved runbooks directory, including symlinks.

## Evidence interpretation

The incident brief queries Statuspage health, repository changes, and workflow runs concurrently for the same time window. Its `sourceStatus` reports each provider independently (`statuspage`, `github`, and `githubActions`). `dataCompleteness` is `complete` only when all three providers are available, `partial` when one or more sources are unavailable or partial, and `unavailable` when all three are unavailable.

Workflow runs are exposed in `workflowRuns` and also represented as evidence items (`source: github_actions`, `kind: workflow_run`) with corresponding `workflow_run` signals. Each signal references evidence IDs so a host can trace every finding to its source.

Each evidence item records:

- `eventAt` — the provider-reported event timestamp.
- `observedAt` — when OpsContext received the information.
- `source` and `kind` — where the information came from and what it describes.
- `url` — a source link for verification.

A repository commit does not prove that the commit was deployed. A successful CI workflow run is not proof of deployment, and a failed workflow run is not proof that users are affected. Timestamp proximity does not establish causation. OpsContext reports evidence and limitations; it does not invent a root cause.

## License

MIT
