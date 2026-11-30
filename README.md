# OpsContext MCP Server

An evidence-first MCP server for operational incident triage.

OpsContext brings together public service-status information and public GitHub repository activity, then exposes normalized operational evidence to MCP-compatible hosts through a small, read-only interface.

> **Project status:** Early development. The repository is being built incrementally; the initial scope is intentionally limited to core contracts, two public data providers, and MCP protocol capabilities.

## Why OpsContext?

During an incident, engineers often need to correlate information scattered across service-status pages and source repositories. OpsContext makes that context available to an AI application through the Model Context Protocol (MCP).

It does **not** claim to diagnose an incident or establish causation. It returns traceable evidence, timestamps, source availability, and explicit limitations so that an engineer or an AI host can investigate responsibly.

## Initial scope

The first milestone is deliberately small:

- **Tools**
  - `get_service_health` — retrieve the configured service's public status.
  - `get_recent_changes` — retrieve recent releases and commits from its configured GitHub repository.
  - `build_incident_brief` — combine available evidence into a time-bounded incident brief.
- **Resources**
  - `opscontext://catalog/services` — list configured services.
  - `opscontext://runbooks/{serviceId}` — read a service runbook.
- **Prompt**
  - `incident_triage` — guide an evidence-based investigation.

The server is read-only. It does not deploy code, modify incidents, or write to external systems.

## Design principles

1. **Evidence before inference.** Every factual signal should point back to its source.
2. **Temporal proximity is not causation.** A recent commit is not proof of deployment or incident cause.
3. **Partial results are useful.** A provider failure must not discard evidence successfully retrieved from another provider.
4. **Bounded inputs.** Model-supplied identifiers are validated and resolved through an explicit service registry; arbitrary URLs are never accepted as tool inputs.
5. **Explicit provenance.** Event time and observation time are represented separately.
6. **Protocol-first.** MCP capabilities remain separate from application and provider logic.

## Architecture

```text
MCP Host
   |
   | MCP (stdio in the first milestone)
   v
MCP Server
   |-- Tools
   |-- Resources
   |-- Prompts
   |
Application Services
   |-- Service health
   |-- Recent changes
   |-- Incident brief
   |
Domain Contracts
   |-- Service
   |-- Evidence
   |-- Provider state
   |
Provider Adapters
   |-- Public Statuspage API
   |-- GitHub REST API
```

## Technology

- TypeScript
- Node.js
- Official MCP TypeScript SDK v2
- Zod v4
- pnpm
- Vitest

The implementation follows the current v2 SDK line and the MCP specification implemented by that SDK. See the [official TypeScript SDK documentation](https://ts.sdk.modelcontextprotocol.io/v2/).

## Data sources

- [Atlassian Statuspage](https://developer.status.atlassian.com/api) — public status summaries and incident information.
- [GitHub REST API](https://docs.github.com/en/rest) — public repository releases and commits.

Only public, read-only endpoints are in the initial scope. Service-to-provider mappings are explicitly configured by the operator.

## Security boundaries

- No arbitrary URL input from tools.
- No write operations against providers.
- No secrets or credentials are required for the initial public data sources.
- Provider-returned text is untrusted data and must never be treated as instructions.
- Runbook access is restricted to configured service identifiers.

## Development

The repository is under active development. Setup and run instructions will be added with the first executable server milestone.

## License

MIT
