# @asapo/trello-mcp-server

[![npm version](https://badge.fury.io/js/@asapo%2Ftrello-mcp-server.svg)](https://badge.fury.io/js/@asapo%2Ftrello-mcp-server)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

A Model Context Protocol (MCP) server that provides comprehensive tools for interacting with the Trello API to read, analyze, and comment on Trello cards. Perfect for project management automation and team collaboration workflows.

## Features

- 🎯 **Complete Card Management**: Read card details, comments, and metadata including labels, due dates, and attachments
- 💬 **Comment Integration**: Add comments to cards for status updates and team communication
- 🔍 **Advanced Search**: Search cards across boards or within specific projects with flexible query options
- 📊 **Board Analysis**: Access board information and analyze project structures
- ⚡ **High Performance**: Optimized API calls with comprehensive field selection
- 🔒 **Secure Authentication**: Environment-based API key and token management

## Installation

Install the package globally to use with Claude Desktop or Claude Code:

```bash
npm install -g @asapo/trello-mcp-server
```

Or install locally for development:

```bash
npm install @asapo/trello-mcp-server
```

## Configuration

### Get Trello API Credentials

1. Get your API key from: https://trello.com/app-key
2. Generate a token using your API key at: https://trello.com/1/authorize?expiration=never&scope=read,write&response_type=token&name=MCP%20Server&key=YOUR_API_KEY

### Environment Setup

Set your Trello credentials as environment variables:

```bash
export TRELLO_API_KEY=your_trello_api_key_here
export TRELLO_TOKEN=your_trello_token_here
```

Or create a `.env` file:

```env
TRELLO_API_KEY=your_trello_api_key_here
TRELLO_TOKEN=your_trello_token_here
```

## Usage

### Claude Desktop Integration

Add to your Claude Desktop configuration:

**macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
**Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "trello": {
      "command": "npx",
      "args": ["@asapo/trello-mcp-server"],
      "env": {
        "TRELLO_API_KEY": "your_api_key_here",
        "TRELLO_TOKEN": "your_token_here"
      }
    }
  }
}
```

### Claude Code Integration

Add to your `~/.claude/settings.json`:

```json
{
  "mcp": {
    "servers": {
      "trello": {
        "command": "npx",
        "args": ["@asapo/trello-mcp-server"],
        "env": {
          "TRELLO_API_KEY": "your_api_key_here",
          "TRELLO_TOKEN": "your_token_here"
        }
      }
    }
  }
}
```

## Available Tools

### `get_board_cards`
Retrieve all cards from a specific Trello board with comprehensive metadata.

```typescript
// Parameters
{
  "boardId": "string" // Trello board ID
}
```

### `get_card_details`
Get detailed information about a specific card including members, checklists, and attachments.

```typescript
// Parameters
{
  "cardId": "string" // Trello card ID
}
```

### `get_card_comments`
Fetch all comments and discussion history for a card.

```typescript
// Parameters
{
  "cardId": "string" // Trello card ID
}
```

### `add_card_comment`
Post a new comment to a Trello card for team collaboration.

```typescript
// Parameters
{
  "cardId": "string", // Trello card ID
  "comment": "string" // Comment text to add
}
```

### `search_cards`
Search for cards across boards or within specific projects.

```typescript
// Parameters
{
  "query": "string",     // Search query
  "boardId": "string?"   // Optional: limit to specific board
}
```

## Example Workflows

### Project Analysis
```
Analyze all cards in board 507f1f77bcf86cd799439011 and summarize project status
```

### Task Management
```
Find all overdue cards across my boards and add status update comments
```

### Team Collaboration
```
Get comments from card abc123 and suggest next steps based on the discussion
```

## Development

### Local Development

```bash
# Clone and setup
git clone git@github.com:wachterjohannes/trello-mcp.git
cd trello-mcp
npm install

# Set environment variables
cp .env.example .env
# Edit .env with your Trello credentials

# Build and run
npm run build
npm start
```

### Available Scripts

- `npm run build` - Compile TypeScript to JavaScript
- `npm run dev` - Development mode with watch
- `npm start` - Run the compiled server
- `npm run lint` - Run ESLint

### Project Architecture

```
src/
├── index.ts          # MCP server implementation
└── trello-client.ts  # Trello API client with TypeScript interfaces
```

## Security

- API credentials are never logged or exposed
- Environment-based authentication prevents credential leakage
- Comprehensive input validation on all tool parameters
- Secure handling of Trello API responses

## Troubleshooting

### Common Issues

**Authentication Errors**
```bash
Error: TRELLO_API_KEY and TRELLO_TOKEN environment variables are required
```
→ Ensure your API credentials are properly set in environment variables

**Invalid Board/Card IDs**
```bash
Error: Failed to get board cards: Request failed with status code 400
```
→ Verify the board or card ID exists and you have access permissions

**Rate Limiting**
```bash
Error: Request failed with status code 429
```
→ Trello API rate limits apply; implement retry logic or reduce request frequency

## Publishing

This package is published to npm as `@asapo/trello-mcp-server`. To publish updates:

```bash
npm version patch|minor|major
npm publish
```

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/amazing-feature`
3. Commit changes: `git commit -m 'Add amazing feature'`
4. Push to branch: `git push origin feature/amazing-feature`
5. Open a Pull Request

## License

MIT License - see [LICENSE](LICENSE) file for details.