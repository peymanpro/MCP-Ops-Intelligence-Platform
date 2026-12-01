# @opscontext/mcp-client

A small host-side connection layer for MCP Ops Intelligence Platform. It uses the official
`@modelcontextprotocol/client` SDK and deliberately does not reimplement
JSON-RPC, protocol negotiation, or transport lifecycle.

## Supported transports

- **stdio** for a host that launches a local MCP server process.
- **Streamable HTTP** for a host connecting to a deployed MCP server.

## Example

```ts
import { connectToMcpServer } from "@opscontext/mcp-client";

const connection = await connectToMcpServer(
  { name: "opscontext-host", version: "0.1.0" },
  {
    transport: "http",
    url: "https://example.com/api/mcp",
  },
);

try {
  const { tools } = await connection.client.listTools();
  console.log(tools.map(({ name }) => name));
} finally {
  await connection.close();
}
```

For a local process, use the stdio transport:

```ts
const connection = await connectToMcpServer(
  { name: "opscontext-host", version: "0.1.0" },
  {
    transport: "stdio",
    command: "node",
    args: ["servers/opscontext-mcp-server/dist/index.js"],
  },
);
```

The connection owns the client and transport. Hosts must call `close()`
when finished. HTTP sessions are terminated before the client is closed.

Authentication, authorization policy, server allowlists, connection pooling,
and tool approval belong to the MCP Host; this package only establishes and
manages protocol connections.
