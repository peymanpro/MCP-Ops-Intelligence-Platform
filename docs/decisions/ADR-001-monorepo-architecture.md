# ADR-001: Adopt a TypeScript Monorepo for MCP Ops Intelligence Platform

- **Status:** Accepted
- **Date:** 2026-12-01
- **Decision owners:** MCP Ops Intelligence Platform maintainers

## Context

MCP Ops Intelligence Platform evolves from a focused, read-only MCP server into an enterprise operations intelligence platform. The platform is expected to contain an MCP Host, reusable MCP Client capabilities, one or more MCP Servers, and a user-facing dashboard.

These components belong to one product and need coordinated contracts, testing, local development, and version control. At the same time, they have different runtime responsibilities and must remain independently testable and deployable where appropriate.

The current repository is a working TypeScript MCP server with stdio and stateless Streamable HTTP transports, provider adapters, application services, and a Vercel demo. This decision does not authorize an immediate rewrite or deletion of that implementation.

## Decision

Adopt a **pnpm workspace monorepo**, with Turborepo used for task orchestration when the workspace grows enough to benefit from it.

Use explicit top-level boundaries:

```text
MCP-Ops-Intelligence-Platform/
├── apps/
│   ├── mcp-host/                 # AI application: LLM orchestration, agents, API, auth
│   └── dashboard/                # React user interface
├── packages/
│   ├── mcp-client/               # Reusable MCP client connection and capability handling
│   ├── domain/                   # Product/domain models and application contracts
│   └── shared/                   # Small, genuinely cross-cutting utilities and schemas
├── servers/
│   └── opscontext-mcp-server/    # Existing operational evidence MCP capabilities
├── docs/
│   ├── architecture/
│   ├── security/
│   └── decisions/
├── tests/
│   └── integration/
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── turbo.json
└── tsconfig.base.json
```

Additional MCP Servers (for example monitoring, logging, or DevOps) will be introduced only when there is a concrete integration boundary and independently useful capability. They are not created as empty placeholder packages.

## Component responsibilities

### MCP Host — `apps/mcp-host`

The Host owns the user-facing AI application lifecycle: request handling, identity context, LLM interaction, agent/orchestration logic, policy enforcement, and coordination of MCP clients. It is not merely another MCP Server.

### MCP Client — `packages/mcp-client`

The Client package owns protocol-level client concerns: connecting to configured MCP Servers, transport/session lifecycle, capability discovery, and typed invocation of tools/resources/prompts. It does not own business decisions or LLM orchestration.

The package must use the official MCP TypeScript SDK rather than reimplementing the protocol.

### MCP Server — `servers/opscontext-mcp-server`

Each server exposes a bounded set of MCP capabilities and adapts protocol requests to application services. Tool handlers must remain thin. Domain and application logic must not be duplicated in protocol handlers.

### Dashboard — `apps/dashboard`

The dashboard is a presentation client of the Host's application API. Production browser code must not contain provider secrets or directly own privileged MCP connections.

### Domain and shared packages

Domain/application contracts are shared only where there is a real ownership need. The shared package must not become a dumping ground, and server-specific provider adapters remain with their owning server.

## Dependency and runtime rules

1. Dependencies point inward toward domain/application contracts; domain code does not depend on MCP SDKs, UI frameworks, or provider SDKs.
2. MCP Host depends on the reusable MCP Client package.
3. MCP Servers expose capabilities and call their own application services.
4. MCP Client and MCP Server are separate roles, but may be hosted in the same process in small deployments if there is a deliberate operational reason.
5. The monorepo is a source-control and development boundary, not a requirement to deploy every component as one process.
6. Each app/server must be independently buildable and testable; deployable components must have explicit runtime entrypoints and configuration.
7. Secrets, user authorization, audit records, rate limits, and consequential-action approvals are enforced at the appropriate server/application boundary. Monorepo structure alone is not a security control.

## Incremental migration plan

1. Preserve the current server's behavior and public demo while establishing workspace tooling.
2. Move the existing MCP server into `servers/opscontext-mcp-server` with its tests, configuration, and deployment settings kept together.
3. Add `packages/mcp-client` and verify a real SDK-based client can connect to the existing server over supported transports.
4. Add `apps/mcp-host` with a minimal vertical slice: user request → Host → MCP Client → existing Server → structured evidence response.
5. Add the dashboard integration after the Host API and authentication boundary are defined.
6. Extract additional servers only when a distinct operational domain justifies independent ownership or deployment.

Each migration step must preserve a working build and tests. Avoid a big-bang rewrite.

## Consequences

### Benefits

- Clear separation between Host, Client, Server, UI, and domain responsibilities.
- Shared contracts and coordinated integration tests.
- Easier local development and end-to-end demonstrations.
- Independent deployment remains possible without splitting repositories prematurely.

### Costs and risks

- Workspace configuration and dependency management add complexity.
- Package boundaries can become artificial if code is split before there is a real need.
- CI and deployment pipelines must understand affected workspace packages.
- Cross-package imports must not create circular dependencies or leak internal implementation details.

## Alternatives considered

- **Keep a single MCP server repository:** simplest today, but becomes awkward once the Host, reusable Client, and dashboard are first-class product components.
- **Create a separate repository for every component:** stronger repository isolation, but adds coordination and versioning overhead before the boundaries have stabilized.
- **Put all code in one application package:** initially simple, but obscures runtime roles and makes independent testing and deployment harder.

## Non-goals

- Building several empty MCP Servers in advance.
- Replacing REST APIs with MCP. REST remains appropriate for conventional application and dashboard APIs.
- Treating MCP as the LLM, agent framework, or business-logic layer.
- Rewriting the existing server before its behavior and deployment are protected.
