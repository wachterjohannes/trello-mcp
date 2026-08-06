#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import { createRequire } from "module";
import { TrelloClient } from "./trello-client.js";
import { formatToolResult, getTool, tools } from "./tools.js";

// Reported to MCP clients — read from the package so it can't go stale.
const { version } = createRequire(import.meta.url)("../package.json") as { version: string };

class TrelloMCPServer {
  private server: Server;
  private trelloClient: TrelloClient;

  constructor() {
    this.server = new Server(
      {
        name: "trello-mcp",
        version,
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.trelloClient = new TrelloClient();
    this.setupToolHandlers();
  }

  private setupToolHandlers() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      return {
        tools: tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
        })),
      };
    });

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      try {
        const { name, arguments: args } = request.params;

        const tool = getTool(name);
        if (!tool) {
          throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
        }

        const toolArgs = (args ?? {}) as Record<string, any>;
        const result = await tool.run(this.trelloClient, toolArgs);

        return {
          content: [
            {
              type: "text",
              text: formatToolResult(tool, result, toolArgs),
            },
          ],
        };
      } catch (error) {
        if (error instanceof McpError) {
          throw error;
        }
        throw new McpError(ErrorCode.InternalError, `Tool execution failed: ${error}`);
      }
    });
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error("Trello MCP server running on stdio");
  }
}

// Invoked without arguments (how MCP clients start it) this is a stdio MCP
// server. Invoked with arguments it behaves as the CLI, so that a plain
// `npx @asapo/trello-mcp-server <tool> ...` runs a tool directly.
if (process.argv.length > 2) {
  await import("./cli.js");
} else {
  const server = new TrelloMCPServer();
  server.run().catch(console.error);
}
