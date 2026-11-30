# Host Security Baseline

The Host is the trust boundary for browser and API clients. Do not expose the MCP server directly to untrusted networks.

## Configuration

| Variable | Required | Description |
| --- | --- | --- |
| `OPSCONTEXT_API_KEY` | Yes for protected routes | Bearer secret; minimum 32 characters. Store in the deployment secret manager. |
| `OPSCONTEXT_TOOL_ALLOWLIST` | Yes to invoke tools | Comma-separated exact MCP tool names permitted to this Host instance. Empty means deny all. |
| `OPSCONTEXT_RATE_LIMIT_PER_MINUTE` | No | Positive integer; defaults to 60 requests per actor/IP per minute. |
| `OPSCONTEXT_MCP_SERVER_URL` | For MCP features | Private Streamable HTTP MCP endpoint. |

`GET /health` remains public. Tool discovery and invocation require a valid bearer token. Invocation additionally requires the requested tool to appear in the allowlist. Missing authentication configuration fails closed with HTTP 503; invalid credentials return 401, denied tools return 403, and throttled requests return 429.

## Audit events

The Host emits structured JSON audit records with request ID, pseudonymous actor ID, route, tool name, outcome, status code, and duration. Authorization headers, bearer secrets, request bodies, tool arguments, and upstream response payloads are intentionally excluded.

## Rate-limiter scope

The included in-memory limiter is per process. It is appropriate as a baseline for a single Host instance, not a distributed quota. Multi-instance production deployments must move counters to a shared store (for example Redis) and configure edge-level abuse protection.

## Operational requirements

- Generate a cryptographically random API key of at least 32 characters.
- Inject secrets through the deployment platform; never commit them.
- Restrict the MCP server endpoint to the Host network identity.
- Use TLS between external clients and the Host.
- Rotate keys and review audit events.
- Add user/tenant-scoped identities and policy-backed permissions before multi-tenant use.
