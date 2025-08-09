#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import { TrelloClient } from "./trello-client.js";

class TrelloMCPServer {
  private server: Server;
  private trelloClient: TrelloClient;

  constructor() {
    this.server = new Server(
      {
        name: "trello-mcp",
        version: "1.0.0",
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
        tools: [
          {
            name: "get_board_cards",
            description: "Get all cards from a Trello board",
            inputSchema: {
              type: "object",
              properties: {
                boardId: {
                  type: "string",
                  description: "The ID of the Trello board",
                },
              },
              required: ["boardId"],
            },
          },
          {
            name: "get_card_details",
            description: "Get detailed information about a specific Trello card",
            inputSchema: {
              type: "object",
              properties: {
                cardId: {
                  type: "string",
                  description: "The ID of the Trello card",
                },
              },
              required: ["cardId"],
            },
          },
          {
            name: "get_card_comments",
            description: "Get all comments on a Trello card",
            inputSchema: {
              type: "object",
              properties: {
                cardId: {
                  type: "string",
                  description: "The ID of the Trello card",
                },
              },
              required: ["cardId"],
            },
          },
          {
            name: "add_card_comment",
            description: "Add a comment to a Trello card",
            inputSchema: {
              type: "object",
              properties: {
                cardId: {
                  type: "string",
                  description: "The ID of the Trello card",
                },
                comment: {
                  type: "string",
                  description: "The comment text to add",
                },
              },
              required: ["cardId", "comment"],
            },
          },
          {
            name: "search_cards",
            description: "Search for Trello cards by query",
            inputSchema: {
              type: "object",
              properties: {
                query: {
                  type: "string",
                  description: "Search query for cards",
                },
                boardId: {
                  type: "string",
                  description: "Optional: limit search to specific board",
                },
              },
              required: ["query"],
            },
          },
        ],
      };
    });

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      try {
        const { name, arguments: args } = request.params;

        switch (name) {
          case "get_board_cards":
            return await this.handleGetBoardCards(args as { boardId: string });

          case "get_card_details":
            return await this.handleGetCardDetails(args as { cardId: string });

          case "get_card_comments":
            return await this.handleGetCardComments(args as { cardId: string });

          case "add_card_comment":
            return await this.handleAddCardComment(args as { cardId: string; comment: string });

          case "search_cards":
            return await this.handleSearchCards(args as { query: string; boardId?: string });

          default:
            throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
        }
      } catch (error) {
        if (error instanceof McpError) {
          throw error;
        }
        throw new McpError(ErrorCode.InternalError, `Tool execution failed: ${error}`);
      }
    });
  }

  private async handleGetBoardCards(args: { boardId: string }) {
    const cards = await this.trelloClient.getBoardCards(args.boardId);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(cards, null, 2),
        },
      ],
    };
  }

  private async handleGetCardDetails(args: { cardId: string }) {
    const card = await this.trelloClient.getCardDetails(args.cardId);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(card, null, 2),
        },
      ],
    };
  }

  private async handleGetCardComments(args: { cardId: string }) {
    const comments = await this.trelloClient.getCardComments(args.cardId);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(comments, null, 2),
        },
      ],
    };
  }

  private async handleAddCardComment(args: { cardId: string; comment: string }) {
    const result = await this.trelloClient.addCardComment(args.cardId, args.comment);
    return {
      content: [
        {
          type: "text",
          text: `Comment added successfully: ${JSON.stringify(result, null, 2)}`,
        },
      ],
    };
  }

  private async handleSearchCards(args: { query: string; boardId?: string }) {
    const cards = await this.trelloClient.searchCards(args.query, args.boardId);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(cards, null, 2),
        },
      ],
    };
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error("Trello MCP server running on stdio");
  }
}

const server = new TrelloMCPServer();
server.run().catch(console.error);