# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

- `npm run build` - Compile TypeScript to JavaScript in build/ directory
- `npm run dev` - Run TypeScript compiler in watch mode for development
- `npm start` - Run the compiled MCP server
- `npm run trello` - Run the CLI (e.g. `npm run trello -- list`)
- `npm test` - Build, then run the test suite (`node --test tests/*.test.mjs`)
- `npm run lint` - Run ESLint on TypeScript source files

## Architecture Overview

This is a Model Context Protocol (MCP) server that provides Trello API integration through 24 main tools, plus a CLI that exposes the same tools on the command line. The architecture follows a three-layer design:

### Core Components

**Tool registry (src/tools.ts)**
- Single source of truth for all 24 tools: get_board_cards, get_card_details, get_card_comments, add_card_comment, search_cards, create_card, copy_card, update_card, get_board_lists, create_list, get_board_labels, create_label, update_label, get_card_checklists, create_checklist, add_checklist_item, update_checklist_item, delete_checklist, attach_card_link, attach_card_file, get_card_attachments, get_board_custom_fields, get_card_custom_fields, set_card_custom_field
- Each entry holds the tool name, description, JSON Schema, a `run(client, args)` implementation delegating to TrelloClient, and an optional `format` used for the MCP text response
- Adding a tool here surfaces it in the MCP server, the CLI and the script runner at once

**TrelloMCPServer (src/index.ts)**
- Main MCP server class using @modelcontextprotocol/sdk
- Implements stdio transport for Claude Desktop integration
- Serves tool definitions and dispatches calls via the registry in src/tools.ts
- Comprehensive error handling with McpError wrapping
- When started with command line arguments it delegates to the CLI instead, so `npx @asapo/trello-mcp-server <tool>` works without a second binary

**CLI (src/cli.ts, src/script.ts)**
- `trello <tool> [args]` runs a single tool; required arguments may be positional, everything else is a flag
- Flag parsing is driven by each tool's JSON Schema (type coercion, enum validation, kebab-case aliases, `--json` for a raw argument object)
- `trello run <script.json>` executes a list of tool calls, where later steps reference earlier results through `{{stepId.path}}` placeholders and the environment through `{{env.NAME}}`
- Script validation (unknown tools, duplicate ids, forward references) runs before any API call; `--dry-run` previews resolved calls

**Setup, credentials and agent skills (src/setup.ts, src/config.ts, src/skills.ts)**
- `trello setup` prompts for the API key and token (token input masked), verifies them against `/members/me`, and stores them in `~/.config/trello-cli/credentials.json` at mode 0600; nothing is written if verification fails
- Credential precedence in TrelloClient: `TRELLO_API_KEY`/`TRELLO_TOKEN` (env or `.env`) → stored credentials. This applies to the MCP server too
- `skills/trello-cli/SKILL.md` is bundled in the package and installed into existing agent roots (`~/.claude`, `~/.agents`, `CLAUDE_CONFIG_DIR`); roots are never created implicitly
- Installation happens on global `npm install -g` via `scripts/postinstall.mjs` → `build/install-skills.js`, and on demand via `trello setup`. npm has no update hook, but postinstall re-runs on `npm install -g <pkg>@latest` and `npm update -g`, which is how the skill is refreshed
- The postinstall hook is best-effort: it is a no-op for non-global installs, when `CI` or `TRELLO_NO_AGENT_SKILLS` is set, and swallows all errors so it can never fail an install

**TrelloClient (src/trello-client.ts)**
- Axios-based HTTP client for Trello REST API v1
- Authentication via API key + token in all requests
- TypeScript interfaces: TrelloCard, TrelloComment, TrelloBoardCards, CreateCardParams, UpdateCardParams, TrelloList, CreateListParams, TrelloLabel, CreateLabelParams
- Methods map 1:1 to MCP tools plus additional utility methods (getBoardDetails, getUserBoards)
- Field selection optimization for API responses
- Comprehensive card management with creation and update support for all Trello card parameters (position, due dates, members, labels, location, etc.)
- Card copying via `idCardSource`/`keepFromSource`, so a template card is reproduced by Trello rather than transcribed; `isTemplate` is part of every card read
- List and label management with creation and retrieval capabilities

### Environment Configuration

The server requires two environment variables from .env:
- `TRELLO_API_KEY` - From https://trello.com/app-key
- `TRELLO_TOKEN` - Generated via OAuth flow with read/write scope

TrelloClient constructor validates these are present and throws if missing.

### MCP Integration Pattern

The server follows standard MCP patterns:
1. ListToolsRequestSchema handler returns tool definitions with JSON Schema
2. CallToolRequestSchema handler looks the tool up in the registry and runs it
3. All responses use content array with text type containing JSON stringified results
4. Error boundary catches and rewraps as McpError with appropriate codes

### Development Notes

- Project uses ES modules (type: "module" in package.json)
- TypeScript compilation target is ES2022 with Node resolution
- Trello API responses include comprehensive field sets for cards (labels, members, due dates, etc.)
- Search functionality supports board-scoped queries via query modification