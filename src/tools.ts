import { COPYABLE_CARD_PROPERTIES, TrelloClient } from "./trello-client.js";

/**
 * Single source of truth for the Trello tools exposed by this package.
 *
 * Both entry points consume this registry:
 * - `src/index.ts` serves the tools over MCP (stdio)
 * - `src/cli.ts` serves the same tools on the command line
 */

export interface JsonSchemaProperty {
  type?: string | string[];
  enum?: string[];
  items?: JsonSchemaProperty;
  oneOf?: JsonSchemaProperty[];
  description?: string;
}

export interface ToolInputSchema {
  type: "object";
  properties: Record<string, JsonSchemaProperty>;
  required?: string[];
}

export interface ToolDefinition<TArgs = Record<string, any>> {
  name: string;
  description: string;
  inputSchema: ToolInputSchema;
  run: (client: TrelloClient, args: TArgs) => Promise<unknown>;
  /** Text representation for MCP responses. Defaults to pretty-printed JSON. */
  format?: (result: any, args: TArgs) => string;
}

function defineTool<TArgs>(definition: ToolDefinition<TArgs>): ToolDefinition {
  return definition as ToolDefinition;
}

const LABEL_COLORS = [
  "yellow",
  "purple",
  "blue",
  "red",
  "green",
  "orange",
  "black",
  "sky",
  "pink",
  "lime",
];

const POSITION: JsonSchemaProperty = {
  oneOf: [{ type: "number" }, { type: "string", enum: ["top", "bottom"] }],
};

export const tools: ToolDefinition[] = [
  defineTool<{ boardId: string }>({
    name: "get_board_cards",
    description: "Get all cards from a Trello board",
    inputSchema: {
      type: "object",
      properties: {
        boardId: { type: "string", description: "The ID of the Trello board" },
      },
      required: ["boardId"],
    },
    run: (client, args) => client.getBoardCards(args.boardId),
  }),

  defineTool<{ cardId: string }>({
    name: "get_card_details",
    description: "Get detailed information about a specific Trello card",
    inputSchema: {
      type: "object",
      properties: {
        cardId: { type: "string", description: "The ID of the Trello card" },
      },
      required: ["cardId"],
    },
    run: (client, args) => client.getCardDetails(args.cardId),
  }),

  defineTool<{ cardId: string }>({
    name: "get_card_comments",
    description: "Get all comments on a Trello card",
    inputSchema: {
      type: "object",
      properties: {
        cardId: { type: "string", description: "The ID of the Trello card" },
      },
      required: ["cardId"],
    },
    run: (client, args) => client.getCardComments(args.cardId),
  }),

  defineTool<{ cardId: string; comment: string }>({
    name: "add_card_comment",
    description: "Add a comment to a Trello card",
    inputSchema: {
      type: "object",
      properties: {
        cardId: { type: "string", description: "The ID of the Trello card" },
        comment: { type: "string", description: "The comment text to add" },
      },
      required: ["cardId", "comment"],
    },
    run: (client, args) => client.addCardComment(args.cardId, args.comment),
    format: (result) => `Comment added successfully: ${JSON.stringify(result, null, 2)}`,
  }),

  defineTool<{ query: string; boardId?: string }>({
    name: "search_cards",
    description: "Search for Trello cards by query",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query for cards" },
        boardId: {
          type: "string",
          description: "Optional: limit search to specific board",
        },
      },
      required: ["query"],
    },
    run: (client, args) => client.searchCards(args.query, args.boardId),
  }),

  defineTool<{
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
  }>({
    name: "create_card",
    description: "Create a new card in a Trello list",
    inputSchema: {
      type: "object",
      properties: {
        idList: {
          type: "string",
          description: "The ID of the list where the card will be created",
        },
        name: { type: "string", description: "The name/title of the card" },
        desc: {
          type: "string",
          description: "Optional: The description of the card (supports Markdown)",
        },
        pos: {
          ...POSITION,
          description:
            "Optional: Position of the card in the list (number, 'top', or 'bottom')",
        },
        due: {
          type: "string",
          description:
            "Optional: Due date in ISO 8601 format (e.g., '2024-12-31T23:59:59.000Z')",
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
        urlSource: { type: "string", description: "Optional: URL to create card from" },
        address: {
          type: "string",
          description: "Optional: Physical address for location",
        },
        locationName: { type: "string", description: "Optional: Name of the location" },
        coordinates: {
          type: "string",
          description: "Optional: Geographic coordinates (latitude,longitude)",
        },
      },
      required: ["idList", "name"],
    },
    run: (client, args) => client.createCard(args),
    format: (result) => `Card created successfully: ${JSON.stringify(result, null, 2)}`,
  }),

  defineTool<{
    idCardSource: string;
    idList: string;
    name?: string;
    desc?: string;
    pos?: number | "top" | "bottom";
    keepFromSource?: string;
  }>({
    name: "copy_card",
    description:
      "Create a card as a copy of an existing card — the way to use a template card. " +
      "Trello copies description, labels, checklists and custom field values itself.",
    inputSchema: {
      type: "object",
      properties: {
        idCardSource: {
          type: "string",
          description: "The ID of the card to copy (a template card, or any other card)",
        },
        idList: {
          type: "string",
          description: "The ID of the list where the copy will be created",
        },
        name: {
          type: "string",
          description: "Optional: Title of the copy (defaults to the source card's title)",
        },
        desc: {
          type: "string",
          description:
            "Optional: Description of the copy, replacing the source card's (supports Markdown)",
        },
        pos: {
          ...POSITION,
          description:
            "Optional: Position of the copy in the list (number, 'top', or 'bottom')",
        },
        keepFromSource: {
          type: "string",
          description:
            `Optional: What to carry over — 'all' (default) or a comma-separated subset of: ${COPYABLE_CARD_PROPERTIES.join(", ")}`,
        },
      },
      required: ["idCardSource", "idList"],
    },
    run: (client, args) => client.copyCard(args),
    format: (result) => `Card copied successfully: ${JSON.stringify(result, null, 2)}`,
  }),

  defineTool<{ boardId: string }>({
    name: "get_board_lists",
    description: "Get all lists from a Trello board",
    inputSchema: {
      type: "object",
      properties: {
        boardId: { type: "string", description: "The ID of the Trello board" },
      },
      required: ["boardId"],
    },
    run: (client, args) => client.getBoardLists(args.boardId),
  }),

  defineTool<{ name: string; idBoard: string; pos?: number | "top" | "bottom" }>({
    name: "create_list",
    description: "Create a new list on a Trello board",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "The name of the list" },
        idBoard: {
          type: "string",
          description: "The ID of the board where the list will be created",
        },
        pos: {
          ...POSITION,
          description: "Optional: Position of the list (number, 'top', or 'bottom')",
        },
      },
      required: ["name", "idBoard"],
    },
    run: (client, args) => client.createList(args),
    format: (result) => `List created successfully: ${JSON.stringify(result, null, 2)}`,
  }),

  defineTool<{ boardId: string }>({
    name: "get_board_labels",
    description: "Get all labels from a Trello board",
    inputSchema: {
      type: "object",
      properties: {
        boardId: { type: "string", description: "The ID of the Trello board" },
      },
      required: ["boardId"],
    },
    run: (client, args) => client.getBoardLabels(args.boardId),
  }),

  defineTool<{
    name: string;
    idBoard: string;
    color?:
      | "yellow"
      | "purple"
      | "blue"
      | "red"
      | "green"
      | "orange"
      | "black"
      | "sky"
      | "pink"
      | "lime";
  }>({
    name: "create_label",
    description: "Create a new label on a Trello board",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "The name of the label" },
        idBoard: {
          type: "string",
          description: "The ID of the board where the label will be created",
        },
        color: {
          type: "string",
          enum: LABEL_COLORS,
          description: "Optional: Color of the label",
        },
      },
      required: ["name", "idBoard"],
    },
    run: (client, args) => client.createLabel(args),
    format: (result) => `Label created successfully: ${JSON.stringify(result, null, 2)}`,
  }),

  defineTool<{ cardId: string }>({
    name: "get_card_checklists",
    description: "Get all checklists (with their items) on a Trello card",
    inputSchema: {
      type: "object",
      properties: {
        cardId: { type: "string", description: "The ID of the Trello card" },
      },
      required: ["cardId"],
    },
    run: (client, args) => client.getCardChecklists(args.cardId),
  }),

  defineTool<{
    idCard: string;
    name: string;
    pos?: number | "top" | "bottom";
    items?: string[];
  }>({
    name: "create_checklist",
    description:
      "Create a checklist on a Trello card. Optionally seed it with initial items in one call.",
    inputSchema: {
      type: "object",
      properties: {
        idCard: {
          type: "string",
          description: "The ID of the card to attach the checklist to",
        },
        name: { type: "string", description: "The name of the checklist" },
        pos: {
          ...POSITION,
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
    run: (client, args) => client.createChecklist(args),
    format: (result) => `Checklist created successfully: ${JSON.stringify(result, null, 2)}`,
  }),

  defineTool<{
    idChecklist: string;
    name: string;
    pos?: number | "top" | "bottom";
    checked?: boolean;
  }>({
    name: "add_checklist_item",
    description: "Add an item to an existing checklist",
    inputSchema: {
      type: "object",
      properties: {
        idChecklist: { type: "string", description: "The ID of the checklist" },
        name: { type: "string", description: "The text of the checklist item" },
        pos: { ...POSITION, description: "Optional: Position within the checklist" },
        checked: {
          type: "boolean",
          description: "Optional: Whether the item is checked (default false)",
        },
      },
      required: ["idChecklist", "name"],
    },
    run: (client, args) => client.addChecklistItem(args),
    format: (result) =>
      `Checklist item added successfully: ${JSON.stringify(result, null, 2)}`,
  }),

  defineTool<{
    idCard: string;
    idCheckItem: string;
    name?: string;
    state?: "complete" | "incomplete";
    pos?: number | "top" | "bottom";
  }>({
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
        name: { type: "string", description: "Optional: New text for the item" },
        state: {
          type: "string",
          enum: ["complete", "incomplete"],
          description: "Optional: Completion state",
        },
        pos: {
          ...POSITION,
          description: "Optional: New position within the checklist",
        },
      },
      required: ["idCard", "idCheckItem"],
    },
    run: (client, args) => client.updateChecklistItem(args),
    format: (result) =>
      `Checklist item updated successfully: ${JSON.stringify(result, null, 2)}`,
  }),

  defineTool<{ idChecklist: string }>({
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
    run: async (client, args) => {
      await client.deleteChecklist(args.idChecklist);
      return { deleted: true, idChecklist: args.idChecklist };
    },
    format: (_result, args) => `Checklist ${args.idChecklist} deleted successfully`,
  }),

  defineTool<{ idCard: string; url: string; name?: string }>({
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
        name: { type: "string", description: "Optional: display name for the attachment" },
      },
      required: ["idCard", "url"],
    },
    run: (client, args) => client.attachCardLink(args),
  }),

  defineTool<{ idCard: string; filePath: string; name?: string; mimeType?: string }>({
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
    run: (client, args) => client.attachCardFile(args),
  }),

  defineTool<{ cardId: string }>({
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
    run: (client, args) => client.getCardAttachments(args.cardId),
  }),

  defineTool<{ labelId: string; name?: string; color?: string }>({
    name: "update_label",
    description: "Update an existing Trello label (rename or recolor)",
    inputSchema: {
      type: "object",
      properties: {
        labelId: { type: "string", description: "The ID of the label to update" },
        name: { type: "string", description: "Optional: New name for the label" },
        color: {
          type: "string",
          enum: LABEL_COLORS,
          description: "Optional: New color for the label",
        },
      },
      required: ["labelId"],
    },
    run: (client, args) => client.updateLabel(args),
    format: (result) => `Label updated successfully: ${JSON.stringify(result, null, 2)}`,
  }),

  defineTool<{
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
  }>({
    name: "update_card",
    description: "Update an existing Trello card",
    inputSchema: {
      type: "object",
      properties: {
        cardId: { type: "string", description: "The ID of the card to update" },
        name: { type: "string", description: "Optional: New card title" },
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
          description:
            "Optional: Array of member IDs to assign (replaces existing members)",
        },
        idLabels: {
          type: "array",
          items: { type: "string" },
          description: "Optional: Array of label IDs to attach (replaces existing labels)",
        },
        pos: {
          ...POSITION,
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
        locationName: { type: "string", description: "Optional: Name of the location" },
        coordinates: {
          type: "string",
          description: "Optional: Geographic coordinates (latitude,longitude)",
        },
      },
      required: ["cardId"],
    },
    run: (client, args) => client.updateCard(args),
    format: (result) => `Card updated successfully: ${JSON.stringify(result, null, 2)}`,
  }),

  defineTool<{ boardId: string }>({
    name: "get_board_custom_fields",
    description:
      "Get all Custom Field definitions on a Trello board (requires the Custom Fields Power-Up). Returns each field's id, name, type (text, number, date, checkbox, or list) and — for list/dropdown fields — the available options with their IDs. Use this to discover the customFieldId and option idValue needed by set_card_custom_field.",
    inputSchema: {
      type: "object",
      properties: {
        boardId: { type: "string", description: "The ID of the Trello board" },
      },
      required: ["boardId"],
    },
    run: (client, args) => client.getBoardCustomFields(args.boardId),
  }),

  defineTool<{ cardId: string }>({
    name: "get_card_custom_fields",
    description:
      "Get the Custom Field values on a Trello card. Returns every custom field defined on the card's board merged with its current value on the card (null when unset). List/dropdown values are resolved to the selected option's text, with the raw option ID exposed as idValue.",
    inputSchema: {
      type: "object",
      properties: {
        cardId: { type: "string", description: "The ID of the Trello card" },
      },
      required: ["cardId"],
    },
    run: (client, args) => client.getCardCustomFields(args.cardId),
  }),

  defineTool<{
    cardId: string;
    customFieldId: string;
    idValue?: string;
    text?: string;
    number?: number | string;
    date?: string;
    checked?: boolean;
    clear?: boolean;
  }>({
    name: "set_card_custom_field",
    description:
      'Set (or clear) a Custom Field value on a Trello card. The value input depends on the field type: for list/dropdown fields pass `idValue` (the option ID, obtainable from get_board_custom_fields; pass "" to clear); for text/number/date/checkbox fields pass `text`, `number`, `date` (ISO 8601), or `checked` respectively, or pass `clear: true` to remove the value.',
    inputSchema: {
      type: "object",
      properties: {
        cardId: { type: "string", description: "The ID of the Trello card" },
        customFieldId: {
          type: "string",
          description: "The ID of the custom field (from get_board_custom_fields)",
        },
        idValue: {
          type: "string",
          description:
            'For list/dropdown fields: the option ID to select. Pass an empty string ("") to clear a list field.',
        },
        text: { type: "string", description: "For text fields: the text value to set" },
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
            'Clear a text/number/date/checkbox field. For list fields, pass idValue: "" instead.',
        },
      },
      required: ["cardId", "customFieldId"],
    },
    run: (client, args) => client.setCardCustomField(args),
    format: (result) =>
      `Custom field set successfully: ${JSON.stringify(result, null, 2)}`,
  }),
];

const toolsByName = new Map(tools.map((tool) => [tool.name, tool]));

export function getTool(name: string): ToolDefinition | undefined {
  return toolsByName.get(name);
}

export function formatToolResult(tool: ToolDefinition, result: unknown, args: any): string {
  return tool.format
    ? tool.format(result, args)
    : JSON.stringify(result, null, 2);
}
