# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

- `npm run build` - Compile TypeScript to JavaScript in build/ directory
- `npm run dev` - Run TypeScript compiler in watch mode for development
- `npm start` - Run the compiled MCP server
- `npm run lint` - Run ESLint on TypeScript source files

## Architecture Overview

This is a Model Context Protocol (MCP) server that provides Trello API integration through 5 main tools. The architecture follows a two-layer design:

### Core Components

**TrelloMCPServer (src/index.ts)**
- Main MCP server class using @modelcontextprotocol/sdk
- Implements stdio transport for Claude Desktop integration
- Registers 5 tools: get_board_cards, get_card_details, get_card_comments, add_card_comment, search_cards
- Each tool handler delegates to TrelloClient methods and returns JSON responses
- Comprehensive error handling with McpError wrapping

**TrelloClient (src/trello-client.ts)**  
- Axios-based HTTP client for Trello REST API v1
- Authentication via API key + token in all requests
- TypeScript interfaces: TrelloCard, TrelloComment, TrelloBoardCards
- Methods map 1:1 to MCP tools plus additional utility methods (getBoardDetails, getUserBoards)
- Field selection optimization for API responses

### Environment Configuration

The server requires two environment variables from .env:
- `TRELLO_API_KEY` - From https://trello.com/app-key
- `TRELLO_TOKEN` - Generated via OAuth flow with read/write scope

TrelloClient constructor validates these are present and throws if missing.

### MCP Integration Pattern

The server follows standard MCP patterns:
1. ListToolsRequestSchema handler returns tool definitions with JSON Schema
2. CallToolRequestSchema handler routes to appropriate methods
3. All responses use content array with text type containing JSON stringified results
4. Error boundary catches and rewraps as McpError with appropriate codes

### Development Notes

- Project uses ES modules (type: "module" in package.json)
- TypeScript compilation target is ES2022 with Node resolution
- Trello API responses include comprehensive field sets for cards (labels, members, due dates, etc.)
- Search functionality supports board-scoped queries via query modification