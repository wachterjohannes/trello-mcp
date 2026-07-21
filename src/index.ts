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
          {
            name: "create_card",
            description: "Create a new card in a Trello list",
            inputSchema: {
              type: "object",
              properties: {
                idList: {
                  type: "string",
                  description: "The ID of the list where the card will be created",
                },
                name: {
                  type: "string",
                  description: "The name/title of the card",
                },
                desc: {
                  type: "string",
                  description: "Optional: The description of the card (supports Markdown)",
                },
                pos: {
                  oneOf: [
                    { type: "number" },
                    { type: "string", enum: ["top", "bottom"] }
                  ],
                  description: "Optional: Position of the card in the list (number, 'top', or 'bottom')",
                },
                due: {
                  type: "string",
                  description: "Optional: Due date in ISO 8601 format (e.g., '2024-12-31T23:59:59.000Z')",
                },
                dueComplete: {
                  type: "boolean",
                  description: "Optional: Whether the due date is complete",
                },
                idMembers: {
                  type: "array",
                  items: { type: "string" },
                  description: "Optional: Array of member IDs to assign to the card",
                },
                idLabels: {
                  type: "array",
                  items: { type: "string" },
                  description: "Optional: Array of label IDs to attach to the card",
                },
                urlSource: {
                  type: "string",
                  description: "Optional: URL to create card from",
                },
                address: {
                  type: "string",
                  description: "Optional: Physical address for location",
                },
                locationName: {
                  type: "string",
                  description: "Optional: Name of the location",
                },
                coordinates: {
                  type: "string",
                  description: "Optional: Geographic coordinates (latitude,longitude)",
                },
              },
              required: ["idList", "name"],
            },
          },
          {
            name: "get_board_lists",
            description: "Get all lists from a Trello board",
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
            name: "create_list",
            description: "Create a new list on a Trello board",
            inputSchema: {
              type: "object",
              properties: {
                name: {
                  type: "string",
                  description: "The name of the list",
                },
                idBoard: {
                  type: "string",
                  description: "The ID of the board where the list will be created",
                },
                pos: {
                  oneOf: [
                    { type: "number" },
                    { type: "string", enum: ["top", "bottom"] }
                  ],
                  description: "Optional: Position of the list (number, 'top', or 'bottom')",
                },
              },
              required: ["name", "idBoard"],
            },
          },
          {
            name: "get_board_labels",
            description: "Get all labels from a Trello board",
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
            name: "create_label",
            description: "Create a new label on a Trello board",
            inputSchema: {
              type: "object",
              properties: {
                name: {
                  type: "string",
                  description: "The name of the label",
                },
                idBoard: {
                  type: "string",
                  description: "The ID of the board where the label will be created",
                },
                color: {
                  type: "string",
                  enum: ["yellow", "purple", "blue", "red", "green", "orange", "black", "sky", "pink", "lime"],
                  description: "Optional: Color of the label",
                },
              },
              required: ["name", "idBoard"],
            },
          },
          {
            name: "get_card_checklists",
            description: "Get all checklists (with their items) on a Trello card",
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
            name: "create_checklist",
            description: "Create a checklist on a Trello card. Optionally seed it with initial items in one call.",
            inputSchema: {
              type: "object",
              properties: {
                idCard: {
                  type: "string",
                  description: "The ID of the card to attach the checklist to",
                },
                name: {
                  type: "string",
                  description: "The name of the checklist",
                },
                pos: {
                  oneOf: [
                    { type: "number" },
                    { type: "string", enum: ["top", "bottom"] }
                  ],
                  description: "Optional: Position of the checklist on the card",
                },
                items: {
                  type: "array",
                  items: { type: "string" },
                  description: "Optional: Initial checklist items (created in order, all unchecked)",
                },
              },
              required: ["idCard", "name"],
            },
          },
          {
            name: "add_checklist_item",
            description: "Add an item to an existing checklist",
            inputSchema: {
              type: "object",
              properties: {
                idChecklist: {
                  type: "string",
                  description: "The ID of the checklist",
                },
                name: {
                  type: "string",
                  description: "The text of the checklist item",
                },
                pos: {
                  oneOf: [
                    { type: "number" },
                    { type: "string", enum: ["top", "bottom"] }
                  ],
                  description: "Optional: Position within the checklist",
                },
                checked: {
                  type: "boolean",
                  description: "Optional: Whether the item is checked (default false)",
                },
              },
              required: ["idChecklist", "name"],
            },
          },
          {
            name: "update_checklist_item",
            description: "Update a checklist item (rename, mark complete/incomplete, reorder)",
            inputSchema: {
              type: "object",
              properties: {
                idCard: {
                  type: "string",
                  description: "The ID of the card containing the checklist",
                },
                idCheckItem: {
                  type: "string",
                  description: "The ID of the checklist item to update",
                },
                name: {
                  type: "string",
                  description: "Optional: New text for the item",
                },
                state: {
                  type: "string",
                  enum: ["complete", "incomplete"],
                  description: "Optional: Completion state",
                },
                pos: {
                  oneOf: [
                    { type: "number" },
                    { type: "string", enum: ["top", "bottom"] }
                  ],
                  description: "Optional: New position within the checklist",
                },
              },
              required: ["idCard", "idCheckItem"],
            },
          },
          {
            name: "delete_checklist",
            description: "Delete a checklist (and all its items) from a card",
            inputSchema: {
              type: "object",
              properties: {
                idChecklist: {
                  type: "string",
                  description: "The ID of the checklist to delete",
                },
              },
              required: ["idChecklist"],
            },
          },
          {
            name: "attach_card_link",
            description:
              "Attach a URL to a card. When the URL points to another Trello card (e.g. https://trello.com/c/<shortLink>), Trello renders it as a card-preview chip in the target card's sidebar — useful for cross-linking related cards.",
            inputSchema: {
              type: "object",
              properties: {
                idCard: {
                  type: "string",
                  description: "The ID of the card to attach the link to",
                },
                url: {
                  type: "string",
                  description: "The URL to attach (use a Trello card URL for cross-linking)",
                },
                name: {
                  type: "string",
                  description: "Optional: display name for the attachment",
                },
              },
              required: ["idCard", "url"],
            },
          },
          {
            name: "attach_card_file",
            description:
              "Upload a local file from disk as an attachment on a card (e.g. images, PDFs, logs). For attaching a URL instead, use attach_card_link.",
            inputSchema: {
              type: "object",
              properties: {
                idCard: {
                  type: "string",
                  description: "The ID of the card to attach the file to",
                },
                filePath: {
                  type: "string",
                  description: "Absolute path to the local file to upload",
                },
                name: {
                  type: "string",
                  description:
                    "Optional: display name for the attachment (defaults to the file's name)",
                },
                mimeType: {
                  type: "string",
                  description:
                    "Optional: MIME type of the file (e.g. 'image/png'); Trello infers it when omitted",
                },
              },
              required: ["idCard", "filePath"],
            },
          },
          {
            name: "get_card_attachments",
            description: "Get all attachments on a card",
            inputSchema: {
              type: "object",
              properties: {
                cardId: {
                  type: "string",
                  description: "The ID of the card to fetch attachments for",
                },
              },
              required: ["cardId"],
            },
          },
          {
            name: "update_label",
            description: "Update an existing Trello label (rename or recolor)",
            inputSchema: {
              type: "object",
              properties: {
                labelId: {
                  type: "string",
                  description: "The ID of the label to update",
                },
                name: {
                  type: "string",
                  description: "Optional: New name for the label",
                },
                color: {
                  type: "string",
                  enum: ["yellow", "purple", "blue", "red", "green", "orange", "black", "sky", "pink", "lime"],
                  description: "Optional: New color for the label",
                },
              },
              required: ["labelId"],
            },
          },
          {
            name: "update_card",
            description: "Update an existing Trello card",
            inputSchema: {
              type: "object",
              properties: {
                cardId: {
                  type: "string",
                  description: "The ID of the card to update",
                },
                name: {
                  type: "string",
                  description: "Optional: New card title",
                },
                desc: {
                  type: "string",
                  description: "Optional: New card description (supports Markdown)",
                },
                closed: {
                  type: "boolean",
                  description: "Optional: Archive status (true to archive, false to unarchive)",
                },
                idList: {
                  type: "string",
                  description: "Optional: Move card to a different list by list ID",
                },
                idMembers: {
                  type: "array",
                  items: { type: "string" },
                  description: "Optional: Array of member IDs to assign (replaces existing members)",
                },
                idLabels: {
                  type: "array",
                  items: { type: "string" },
                  description: "Optional: Array of label IDs to attach (replaces existing labels)",
                },
                pos: {
                  oneOf: [
                    { type: "number" },
                    { type: "string", enum: ["top", "bottom"] }
                  ],
                  description: "Optional: New position in the list (number, 'top', or 'bottom')",
                },
                due: {
                  type: ["string", "null"],
                  description: "Optional: Due date (ISO 8601 format) or null to remove",
                },
                dueComplete: {
                  type: "boolean",
                  description: "Optional: Mark due date as complete",
                },
                subscribed: {
                  type: "boolean",
                  description: "Optional: Subscribe to card updates",
                },
                address: {
                  type: "string",
                  description: "Optional: Physical address for location",
                },
                locationName: {
                  type: "string",
                  description: "Optional: Name of the location",
                },
                coordinates: {
                  type: "string",
                  description: "Optional: Geographic coordinates (latitude,longitude)",
                },
              },
              required: ["cardId"],
            },
          },
          {
            name: "get_board_custom_fields",
            description:
              "Get all Custom Field definitions on a Trello board (requires the Custom Fields Power-Up). Returns each field's id, name, type (text, number, date, checkbox, or list) and — for list/dropdown fields — the available options with their IDs. Use this to discover the customFieldId and option idValue needed by set_card_custom_field.",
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
            name: "get_card_custom_fields",
            description:
              "Get the Custom Field values on a Trello card. Returns every custom field defined on the card's board merged with its current value on the card (null when unset). List/dropdown values are resolved to the selected option's text, with the raw option ID exposed as idValue.",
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
            name: "set_card_custom_field",
            description:
              "Set (or clear) a Custom Field value on a Trello card. The value input depends on the field type: for list/dropdown fields pass `idValue` (the option ID, obtainable from get_board_custom_fields; pass \"\" to clear); for text/number/date/checkbox fields pass `text`, `number`, `date` (ISO 8601), or `checked` respectively, or pass `clear: true` to remove the value.",
            inputSchema: {
              type: "object",
              properties: {
                cardId: {
                  type: "string",
                  description: "The ID of the Trello card",
                },
                customFieldId: {
                  type: "string",
                  description: "The ID of the custom field (from get_board_custom_fields)",
                },
                idValue: {
                  type: "string",
                  description:
                    "For list/dropdown fields: the option ID to select. Pass an empty string (\"\") to clear a list field.",
                },
                text: {
                  type: "string",
                  description: "For text fields: the text value to set",
                },
                number: {
                  oneOf: [{ type: "number" }, { type: "string" }],
                  description: "For number fields: the numeric value to set",
                },
                date: {
                  type: "string",
                  description: "For date fields: the value in ISO 8601 format",
                },
                checked: {
                  type: "boolean",
                  description: "For checkbox fields: whether the box is checked",
                },
                clear: {
                  type: "boolean",
                  description:
                    "Clear a text/number/date/checkbox field. For list fields, pass idValue: \"\" instead.",
                },
              },
              required: ["cardId", "customFieldId"],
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

          case "create_card":
            return await this.handleCreateCard(args as {
              idList: string;
              name: string;
              desc?: string;
              pos?: number | "top" | "bottom";
              due?: string;
              dueComplete?: boolean;
              idMembers?: string[];
              idLabels?: string[];
              urlSource?: string;
              address?: string;
              locationName?: string;
              coordinates?: string;
            });

          case "get_board_lists":
            return await this.handleGetBoardLists(args as { boardId: string });

          case "create_list":
            return await this.handleCreateList(args as {
              name: string;
              idBoard: string;
              pos?: number | "top" | "bottom";
            });

          case "get_board_labels":
            return await this.handleGetBoardLabels(args as { boardId: string });

          case "create_label":
            return await this.handleCreateLabel(args as {
              name: string;
              idBoard: string;
              color?: "yellow" | "purple" | "blue" | "red" | "green" | "orange" | "black" | "sky" | "pink" | "lime";
            });

          case "get_card_checklists":
            return await this.handleGetCardChecklists(args as { cardId: string });

          case "create_checklist":
            return await this.handleCreateChecklist(args as {
              idCard: string;
              name: string;
              pos?: number | "top" | "bottom";
              items?: string[];
            });

          case "add_checklist_item":
            return await this.handleAddChecklistItem(args as {
              idChecklist: string;
              name: string;
              pos?: number | "top" | "bottom";
              checked?: boolean;
            });

          case "update_checklist_item":
            return await this.handleUpdateChecklistItem(args as {
              idCard: string;
              idCheckItem: string;
              name?: string;
              state?: "complete" | "incomplete";
              pos?: number | "top" | "bottom";
            });

          case "delete_checklist":
            return await this.handleDeleteChecklist(args as { idChecklist: string });

          case "attach_card_link":
            return await this.handleAttachCardLink(args as {
              idCard: string;
              url: string;
              name?: string;
            });

          case "attach_card_file":
            return await this.handleAttachCardFile(args as {
              idCard: string;
              filePath: string;
              name?: string;
              mimeType?: string;
            });

          case "get_card_attachments":
            return await this.handleGetCardAttachments(args as { cardId: string });

          case "update_label":
            return await this.handleUpdateLabel(args as {
              labelId: string;
              name?: string;
              color?: string;
            });

          case "update_card":
            return await this.handleUpdateCard(args as {
              cardId: string;
              name?: string;
              desc?: string;
              closed?: boolean;
              idList?: string;
              idMembers?: string[];
              idLabels?: string[];
              pos?: number | "top" | "bottom";
              due?: string | null;
              dueComplete?: boolean;
              subscribed?: boolean;
              address?: string;
              locationName?: string;
              coordinates?: string;
            });

          case "get_board_custom_fields":
            return await this.handleGetBoardCustomFields(args as { boardId: string });

          case "get_card_custom_fields":
            return await this.handleGetCardCustomFields(args as { cardId: string });

          case "set_card_custom_field":
            return await this.handleSetCardCustomField(args as {
              cardId: string;
              customFieldId: string;
              idValue?: string;
              text?: string;
              number?: number | string;
              date?: string;
              checked?: boolean;
              clear?: boolean;
            });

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

  private async handleCreateCard(args: {
    idList: string;
    name: string;
    desc?: string;
    pos?: number | "top" | "bottom";
    due?: string;
    dueComplete?: boolean;
    idMembers?: string[];
    idLabels?: string[];
    urlSource?: string;
    address?: string;
    locationName?: string;
    coordinates?: string;
  }) {
    const card = await this.trelloClient.createCard(args);
    return {
      content: [
        {
          type: "text",
          text: `Card created successfully: ${JSON.stringify(card, null, 2)}`,
        },
      ],
    };
  }

  private async handleGetBoardLists(args: { boardId: string }) {
    const lists = await this.trelloClient.getBoardLists(args.boardId);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(lists, null, 2),
        },
      ],
    };
  }

  private async handleCreateList(args: {
    name: string;
    idBoard: string;
    pos?: number | "top" | "bottom";
  }) {
    const list = await this.trelloClient.createList(args);
    return {
      content: [
        {
          type: "text",
          text: `List created successfully: ${JSON.stringify(list, null, 2)}`,
        },
      ],
    };
  }

  private async handleGetBoardLabels(args: { boardId: string }) {
    const labels = await this.trelloClient.getBoardLabels(args.boardId);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(labels, null, 2),
        },
      ],
    };
  }

  private async handleCreateLabel(args: {
    name: string;
    idBoard: string;
    color?: "yellow" | "purple" | "blue" | "red" | "green" | "orange" | "black" | "sky" | "pink" | "lime";
  }) {
    const label = await this.trelloClient.createLabel(args);
    return {
      content: [
        {
          type: "text",
          text: `Label created successfully: ${JSON.stringify(label, null, 2)}`,
        },
      ],
    };
  }

  private async handleGetCardChecklists(args: { cardId: string }) {
    const checklists = await this.trelloClient.getCardChecklists(args.cardId);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(checklists, null, 2),
        },
      ],
    };
  }

  private async handleCreateChecklist(args: {
    idCard: string;
    name: string;
    pos?: number | "top" | "bottom";
    items?: string[];
  }) {
    const checklist = await this.trelloClient.createChecklist(args);
    return {
      content: [
        {
          type: "text",
          text: `Checklist created successfully: ${JSON.stringify(checklist, null, 2)}`,
        },
      ],
    };
  }

  private async handleAddChecklistItem(args: {
    idChecklist: string;
    name: string;
    pos?: number | "top" | "bottom";
    checked?: boolean;
  }) {
    const item = await this.trelloClient.addChecklistItem(args);
    return {
      content: [
        {
          type: "text",
          text: `Checklist item added successfully: ${JSON.stringify(item, null, 2)}`,
        },
      ],
    };
  }

  private async handleUpdateChecklistItem(args: {
    idCard: string;
    idCheckItem: string;
    name?: string;
    state?: "complete" | "incomplete";
    pos?: number | "top" | "bottom";
  }) {
    const item = await this.trelloClient.updateChecklistItem(args);
    return {
      content: [
        {
          type: "text",
          text: `Checklist item updated successfully: ${JSON.stringify(item, null, 2)}`,
        },
      ],
    };
  }

  private async handleDeleteChecklist(args: { idChecklist: string }) {
    await this.trelloClient.deleteChecklist(args.idChecklist);
    return {
      content: [
        {
          type: "text",
          text: `Checklist ${args.idChecklist} deleted successfully`,
        },
      ],
    };
  }

  private async handleAttachCardLink(args: {
    idCard: string;
    url: string;
    name?: string;
  }) {
    const attachment = await this.trelloClient.attachCardLink(args);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(attachment, null, 2),
        },
      ],
    };
  }

  private async handleAttachCardFile(args: {
    idCard: string;
    filePath: string;
    name?: string;
    mimeType?: string;
  }) {
    const attachment = await this.trelloClient.attachCardFile(args);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(attachment, null, 2),
        },
      ],
    };
  }

  private async handleGetCardAttachments(args: { cardId: string }) {
    const attachments = await this.trelloClient.getCardAttachments(args.cardId);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(attachments, null, 2),
        },
      ],
    };
  }

  private async handleUpdateCard(args: {
    cardId: string;
    name?: string;
    desc?: string;
    closed?: boolean;
    idList?: string;
    idMembers?: string[];
    idLabels?: string[];
    pos?: number | "top" | "bottom";
    due?: string | null;
    dueComplete?: boolean;
    subscribed?: boolean;
    address?: string;
    locationName?: string;
    coordinates?: string;
  }) {
    const card = await this.trelloClient.updateCard(args);
    return {
      content: [
        {
          type: "text",
          text: `Card updated successfully: ${JSON.stringify(card, null, 2)}`,
        },
      ],
    };
  }

  private async handleUpdateLabel(args: {
    labelId: string;
    name?: string;
    color?: string;
  }) {
    const label = await this.trelloClient.updateLabel(args);
    return {
      content: [
        {
          type: "text",
          text: `Label updated successfully: ${JSON.stringify(label, null, 2)}`,
        },
      ],
    };
  }

  private async handleGetBoardCustomFields(args: { boardId: string }) {
    const fields = await this.trelloClient.getBoardCustomFields(args.boardId);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(fields, null, 2),
        },
      ],
    };
  }

  private async handleGetCardCustomFields(args: { cardId: string }) {
    const fields = await this.trelloClient.getCardCustomFields(args.cardId);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(fields, null, 2),
        },
      ],
    };
  }

  private async handleSetCardCustomField(args: {
    cardId: string;
    customFieldId: string;
    idValue?: string;
    text?: string;
    number?: number | string;
    date?: string;
    checked?: boolean;
    clear?: boolean;
  }) {
    const result = await this.trelloClient.setCardCustomField(args);
    return {
      content: [
        {
          type: "text",
          text: `Custom field set successfully: ${JSON.stringify(result, null, 2)}`,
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