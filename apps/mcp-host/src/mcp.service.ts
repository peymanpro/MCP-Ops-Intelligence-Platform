import {
  Injectable,
  ServiceUnavailableException
} from "@nestjs/common";
import type { OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { connectToMcpServer, type McpConnection } from "@opscontext/mcp-client";
import { loadConfig } from "./config.js";

@Injectable()
export class McpService implements OnModuleInit, OnModuleDestroy {
  private connection: McpConnection | undefined;
  private readonly config = loadConfig();

  async onModuleInit(): Promise<void> {
    if (!this.config.mcpServerUrl) return;

    this.connection = await connectToMcpServer(
      { name: "opscontext-host", version: "0.1.0" },
      { transport: "http", url: this.config.mcpServerUrl }
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.connection?.close();
    this.connection = undefined;
  }

  async listTools() {
    if (!this.connection) {
      throw new ServiceUnavailableException("MCP server is not configured or connected");
    }

    const result = await this.connection.client.listTools();
    return { tools: result.tools };
  }

  async callTool(name: string, args: Record<string, unknown>) {
    if (!this.connection) {
      throw new ServiceUnavailableException("MCP server is not configured or connected");
    }

    return this.connection.client.callTool({
      name,
      arguments: args
    });
  }
}
