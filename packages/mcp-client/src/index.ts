import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

export interface McpClientIdentity {
  name: string;
  version: string;
}

export type McpServerConnectionOptions =
  | {
      transport: "stdio";
      command: string;
      args?: string[];
      cwd?: string;
      env?: Record<string, string>;
    }
  | {
      transport: "http";
      url: string | URL;
    };

export interface McpConnection {
  client: Client;
  close(): Promise<void>;
}

/**
 * Opens one MCP client connection using the official MCP TypeScript SDK.
 *
 * The returned connection owns its transport. Call close() when the host
 * no longer needs the server; HTTP sessions are terminated before shutdown.
 */
export async function connectToMcpServer(
  identity: McpClientIdentity,
  options: McpServerConnectionOptions,
): Promise<McpConnection> {
  const client = new Client(identity);

  const transport =
    options.transport === "stdio"
      ? new StdioClientTransport({
          command: options.command,
          args: options.args ?? [],
          ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
          ...(options.env === undefined ? {} : { env: options.env }),
        })
      : new StreamableHTTPClientTransport(
          options.url instanceof URL ? options.url : new URL(options.url),
        );

  const terminateSession =
    options.transport === "http"
      ? () => transport.terminateSession()
      : async () => undefined;

  try {
    await client.connect(transport);
  } catch (error) {
    await client.close().catch(() => undefined);
    throw error;
  }

  return {
    client,
    async close() {
      try {
        await terminateSession();
      } finally {
        await client.close();
      }
    },
  };
}
